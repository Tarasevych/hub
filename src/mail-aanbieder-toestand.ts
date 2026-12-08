import{api}from'./platform/client';import{invalidateMailViewPreferencesServer}from'./mail-weergave-voorkeuren-server';import{huidigeRuimte}from'./tech/ruimtes/ruimte-signaal';export type MailProviderLabel={id:string;name:string;type:'system'|'user';messageListVisibility?:string;labelListVisibility?:string;messagesTotal:number;messagesUnread:number;color?:{textColor?:string;backgroundColor?:string}};export type MailProviderActivity={count:number;newLatestAt:number};export type MailProviderLabelSnapshot={accountId:string;labels:MailProviderLabel[];observedAt:number;source:string;activity:Record<string,MailProviderActivity>};type MailProviderContext={service:string;sourceOrigin:string;tabContext:string};type Listener=(snapshot:MailProviderLabelSnapshot)=>void;const LABELS_STORAGE_PREFIX='tsv:mail-labels-snapshot-v1:',LABELS_FRESH_TTL_MS=300_000,SWR_TTL_MS=15_000,SWR_BOOTSTRAP_PREFIX='tsv:mail-swr-bootstrap-v1:',SWR_GOOGLE_ACCOUNTS_PREFIX='tsv:mail-swr-google-accounts-v1:',SWR_ACCOUNTS_LIST_PREFIX='tsv:mail-swr-accounts-list-v1:',SWR_IMAP_PREFIX='tsv:mail-swr-imap-v1:',latest=new Map<string,MailProviderLabelSnapshot>(),pending=new Map<string,Promise<MailProviderLabelSnapshot>>(),requestVersion=new Map<string,number>(),listeners=new Set<Listener>();
type SwrEntry<T>={ts:number;value:T};
let swrGeneratie=0;
let activeOwnerScope='';
const swrPart=(value:string)=>encodeURIComponent(String(value||''));
const resolveOwner=(ownerUserId?:string)=>{
 const schoon=String(ownerUserId||'').trim();
 if(schoon)activeOwnerScope=schoon;
 return swrPart(schoon||activeOwnerScope||'anon');
};
const swrScope=(context:Pick<MailProviderContext,'service'|'sourceOrigin'|'tabContext'>,ownerUserId?:string)=>`${swrPart(huidigeRuimte())}:${resolveOwner(ownerUserId)}:${swrPart(context.service||'mail')}:${swrPart(context.sourceOrigin)}:${swrPart(context.tabContext)}`;
const createSwrCache=<T>(prefix:string)=>{
 const mem=new Map<string,SwrEntry<T>>();
 const inflight=new Map<string,Promise<T>>();
 const read=(key:string):T|null=>{
  const now=Date.now();
  const inMem=mem.get(key);
  if(inMem&&now-inMem.ts<SWR_TTL_MS)return inMem.value;
  if(inMem)mem.delete(key);
  try{
   if(typeof sessionStorage!=='undefined'){
    const raw=sessionStorage.getItem(`${prefix}${key}`);
    if(raw){
     const parsed=JSON.parse(raw)as SwrEntry<T>;
     if(parsed&&typeof parsed.ts==='number'&&now-parsed.ts<SWR_TTL_MS&&'value'in parsed){
      mem.set(key,parsed);
      return parsed.value;
     }
     sessionStorage.removeItem(`${prefix}${key}`);
    }
   }
  }catch{}
  return null;
 };
 const write=(key:string,value:T)=>{
  const entry:SwrEntry<T>={ts:Date.now(),value};
  mem.set(key,entry);
  try{if(typeof sessionStorage!=='undefined')sessionStorage.setItem(`${prefix}${key}`,JSON.stringify(entry))}catch{}
 };
 const load=(key:string,fetcher:()=>Promise<T>,force=false):Promise<T>=>{
  if(!force){
   const cached=read(key);
   if(cached!==null)return Promise.resolve(cached);
   const active=inflight.get(key);
   if(active)return active;
  }
  const startGen=swrGeneratie;
  const work=fetcher().then(value=>{if(swrGeneratie===startGen)write(key,value);return value}).finally(()=>{if(inflight.get(key)===work)inflight.delete(key)});
  inflight.set(key,work);
  return work;
 };
 const clear=()=>{
  mem.clear();
  inflight.clear();
  try{
   if(typeof sessionStorage!=='undefined'){
    for(let i=sessionStorage.length-1;i>=0;i-=1){
     const k=sessionStorage.key(i)||'';
     if(k.startsWith(prefix))sessionStorage.removeItem(k);
    }
   }
  }catch{}
 };
 return{read,write,load,clear};
};
const bootstrapSwr=createSwrCache<unknown>(SWR_BOOTSTRAP_PREFIX);
const googleAccountsSwr=createSwrCache<unknown>(SWR_GOOGLE_ACCOUNTS_PREFIX);
const accountsListSwr=createSwrCache<unknown>(SWR_ACCOUNTS_LIST_PREFIX);
const imapSwr=createSwrCache<unknown>(SWR_IMAP_PREFIX);
export const setMailSwrOwnerUserId=(ownerUserId:string)=>{
 const schoon=String(ownerUserId||'').trim();
 if(schoon)activeOwnerScope=schoon;
};
export const seedMailGoogleAccountsCache=(context:MailProviderContext,snapshot:unknown,ownerUserId='')=>{
 if(snapshot&&typeof snapshot==='object')googleAccountsSwr.write(swrScope(context,ownerUserId),snapshot);
};
export const seedMailAccountsListCache=(context:MailProviderContext,payload:unknown,ownerUserId='')=>{
 if(payload&&typeof payload==='object')accountsListSwr.write(swrScope(context,ownerUserId),payload);
};
export const loadMailBootstrapCached=<T>(ownerUserId:string,context:MailProviderContext,fetcher:()=>Promise<T>,force=false):Promise<T>=>{
 const scope=swrScope(context,ownerUserId);
 const startGen=swrGeneratie;
 return bootstrapSwr.load(scope,()=>fetcher().then(next=>{
  if(swrGeneratie===startGen){
   const obj=next as {googleMail?:unknown;mailAccounts?:unknown[];platform?:unknown}|null;
   if(obj?.googleMail)seedMailGoogleAccountsCache(context,obj.googleMail,ownerUserId);
   if(Array.isArray(obj?.mailAccounts))seedMailAccountsListCache(context,{accounts:obj.mailAccounts,platform:obj.platform},ownerUserId);
  }
  return next;
 }),force)as Promise<T>;
};
export const loadMailGoogleAccountsCached=<T>(context:MailProviderContext,fetcher:()=>Promise<T>,force=false,ownerUserId=''):Promise<T>=>googleAccountsSwr.load(swrScope(context,ownerUserId),fetcher,force)as Promise<T>;
export const loadMailAccountsListCached=<T>(context:MailProviderContext,fetcher:()=>Promise<T>,force=false,ownerUserId=''):Promise<T>=>accountsListSwr.load(swrScope(context,ownerUserId),fetcher,force)as Promise<T>;
export const loadMailImapProvidersCached=<T>(context:MailProviderContext,fetcher:()=>Promise<T>,force=false,ownerUserId=''):Promise<T>=>imapSwr.load(swrScope(context,ownerUserId),fetcher,force)as Promise<T>;
export const invalidateMailAccountsSwrCache=()=>{
 swrGeneratie+=1;
 activeOwnerScope='';
 bootstrapSwr.clear();
 googleAccountsSwr.clear();
 accountsListSwr.clear();
 imapSwr.clear();
 latest.clear();
 pending.clear();
 requestVersion.clear();
 invalidateMailViewPreferencesServer();
 try{
  for(const opslag of[typeof sessionStorage!=='undefined'?sessionStorage:null,typeof localStorage!=='undefined'?localStorage:null]){
   if(!opslag)continue;
   for(let i=opslag.length-1;i>=0;i-=1){
    const k=opslag.key(i)||'';
    if(k.startsWith(LABELS_STORAGE_PREFIX)||k.startsWith('tsv:mail-swr-'))opslag.removeItem(k);
   }
  }
 }catch{}
};
const emit=(snapshot:MailProviderLabelSnapshot)=>{for(const listener of listeners)listener(snapshot)},storageKey=(accountId:string,ownerUserId='')=>`${LABELS_STORAGE_PREFIX}${huidigeRuimte()}:${resolveOwner(ownerUserId)}:${accountId.trim()}`,memoryKey=(accountId:string,ownerUserId='')=>`${huidigeRuimte()}:${resolveOwner(ownerUserId)}:${accountId.trim()}`;export const readCachedMailProviderLabelSnapshot=(accountId:string,ownerUserId=''):MailProviderLabelSnapshot|null=>{const key=accountId.trim();if(!key)return null;const mem=latest.get(memoryKey(key,ownerUserId));if(mem)return mem;try{const sk=storageKey(key,ownerUserId),raw=typeof sessionStorage!=='undefined'&&sessionStorage.getItem(sk)||typeof localStorage!=='undefined'&&localStorage.getItem(sk)||'';if(!raw)return null;const parsed=JSON.parse(raw)as MailProviderLabelSnapshot;if(parsed&&parsed.accountId===key&&Array.isArray(parsed.labels)){latest.set(memoryKey(key,ownerUserId),parsed);return parsed}}catch{}return null};const writeCachedMailProviderLabelSnapshot=(snapshot:MailProviderLabelSnapshot,ownerUserId='')=>{try{const sk=storageKey(snapshot.accountId,ownerUserId), payload=JSON.stringify(snapshot);if(typeof sessionStorage!=='undefined')sessionStorage.setItem(sk,payload);if(typeof localStorage!=='undefined')localStorage.setItem(sk,payload)}catch{}};export const loadMailProviderLabelSnapshot=async(context:MailProviderContext,accountId:string,force=false,ownerUserId=''):Promise<MailProviderLabelSnapshot>=>{const key=accountId.trim();if(!key)throw new Error('MAIL_ACCOUNT_REQUIRED');const mKey=memoryKey(key,ownerUserId);if(!force){const cached=readCachedMailProviderLabelSnapshot(key,ownerUserId);if(cached&&cached.observedAt>0&&Date.now()-cached.observedAt<LABELS_FRESH_TTL_MS){emit(cached);return cached}const active=pending.get(mKey);if(active)return active}const startGen=swrGeneratie;const request=(requestVersion.get(mKey)||0)+1;requestVersion.set(mKey,request);const work=api.post('/api/owner/mail/google-suite/labels',{...context,accountId:key,manage:true,counts:true}).then(response=>{const meta=(response.data?.snapshot||{})as Record<string,unknown>,snapshot:MailProviderLabelSnapshot={accountId:String(meta.accountId||key),labels:(response.data?.labels||[])as MailProviderLabel[],observedAt:Math.max(0,Number(meta.observedAt||Date.now())),source:String(meta.source||'gmail.labels.get'),activity:(response.data?.activity||meta.activity||{})as Record<string,MailProviderActivity>};if(swrGeneratie!==startGen||requestVersion.get(mKey)!==request)return snapshot;const previous=latest.get(mKey);if(!previous||snapshot.observedAt>=previous.observedAt){latest.set(mKey,snapshot);writeCachedMailProviderLabelSnapshot(snapshot,ownerUserId);emit(snapshot)}return latest.get(mKey)||snapshot}).finally(()=>{if(pending.get(mKey)===work)pending.delete(mKey)});pending.set(mKey,work);return work};export const subscribeMailProviderLabelSnapshots=(listener:Listener)=>{listeners.add(listener);return()=>{listeners.delete(listener)}};