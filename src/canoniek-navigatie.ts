import{canonicalServiceUrl,defaults,domains,idForTab,localSubdomainService,publicServiceIds,resolveCanonicalRoute,serviceForHostname,serviceIds,serviceTabs,tabSlug,type CanonicalLang,type CanonicalRoute,type CanonicalService,type PublicService,type ServiceId}from'./canoniek-dienst';
import{lastPathForService,rememberedTabForPath,rememberServicePath}from'./gedeelde-voorkeuren';
import{leesGedeeldKoppelingUitPadOfZoek}from'../shared/cloud-gedeeld-pad';
export type HubTabId='overview'|'recent'|'tasks'|'calendar'|'notes'|'zoek'|'photos'|'integrations'|'sites';
export type TargetService=CanonicalService;
export type{CanonicalLang,PublicService,ServiceId};
export{defaults,domains,publicServiceIds,serviceIds};
const hubTabs=serviceTabs.hub as readonly HubTabId[];
const isLokaalMultiHost=()=>{
  if(typeof location==='undefined')return false;
  const host=location.hostname.toLowerCase();
  if(localSubdomainService(host))return true;
  if(host!=='localhost')return false;
  const q=new URLSearchParams(location.search||'');
  if(serviceIds.includes(String(q.get('service')||'') as CanonicalService))return false;
  return location.port==='18190'||resolveCanonicalRoute().service==='identity';
};
const isLokaal8091=()=>typeof location!=='undefined'&&!isLokaalMultiHost()&&/^(127\.0\.0\.1|localhost|\[::1\])$/i.test(location.hostname)&&Boolean(location.port);
const lokaalServiceUrl=(target:TargetService,targetTab='',lang:CanonicalLang='uk',explicitTab=false)=>{
  const resolved=targetTab&&serviceTabs[target].includes(targetTab)?targetTab:defaults[target];
  const slug=explicitTab?encodeURIComponent(tabSlug(resolved)):'';
  const portPart=location.port?`:${location.port}`:'';
  const huidigeHost=location.hostname.toLowerCase();
  const opLocalhost=huidigeHost==='localhost'||huidigeHost.endsWith('.localhost');
  const host=opLocalhost
    ?(target==='identity'?`localhost${portPart}`:`${domains[target].split('.')[0]}.localhost${portPart}`)
    :`${domains[target]}${portPart}`;
  const url=new URL(`http://${host}/${slug}`);
  const heeftLangParam=new URLSearchParams(location.search||'').has('lang');
  const docIsNl=typeof document!=='undefined'&&document.documentElement?.lang==='nl';
  if(url.origin!==location.origin&&(lang==='nl'||heeftLangParam||docIsNl))url.searchParams.set('lang',lang);
  return url.toString();
};
const forbidden=/^(token|code|proof|handoff|transaction|request|auth_broker|oauth_code|oauth_error)$/i;
const clean=(url:URL)=>{for(const key of[...url.searchParams.keys()])if(forbidden.test(key))url.searchParams.delete(key)};
const commit=(url:URL,mode:'push'|'replace')=>{const next=`${url.pathname}${url.search}${url.hash}`,current=`${location.pathname}${location.search}${location.hash}`;if(next===current)return false;history[mode==='push'?'pushState':'replaceState']({},'',next);return true};
export const sharedRouteSnapshot=():CanonicalRoute=>resolveCanonicalRoute();
export const serviceFromLocation=():ServiceId=>{const service=resolveCanonicalRoute().service;return service==='hub'?'ai':service};
/** Dienst voor de SESSIE-body ({service, tabContext, sourceOrigin}): de dienst van deze host zelf, dus 'hub' op hub.* (serviceFromLocation geeft daar 'ai' voor de weergave; de server weigert die met 403 — G5). */
export const sessieDienst=():CanonicalService=>resolveCanonicalRoute().service;
export const routeLang=():CanonicalLang=>resolveCanonicalRoute().lang;
export const tabFromLocation=(service:ServiceId)=>{const route=resolveCanonicalRoute();return route.service===service&&serviceTabs[service].includes(route.tab)?route.tab:defaults[service]};
export const hubTabFromLocation=():HubTabId=>{const route=resolveCanonicalRoute();return route.service==='hub'&&hubTabs.includes(route.tab as HubTabId)?route.tab as HubTabId:'overview'};
export const routeOnbekend=():boolean=>resolveCanonicalRoute().onbekend===true;
export const normalizeCurrentRoute=(service:ServiceId,tab:string,_lang?:CanonicalLang)=>{const route=resolveCanonicalRoute();if(route.service!==service||route.onbekend)return;const url=new URL(location.href);clean(url);if(isLokaal8091()){if(!url.searchParams.get('service'))url.searchParams.set('service',service);if(tab&&tab!==defaults[service]&&!url.searchParams.get('tab'))url.searchParams.set('tab',tab);commit(url,'replace');return}url.searchParams.delete('service');url.searchParams.delete('tab');url.searchParams.delete('lang');const heeftGedeeldPad=service==='cloud'&&route.tab==='shared'&&Boolean(leesGedeeldKoppelingUitPadOfZoek(location.pathname,''));const validPath=location.pathname==='/'||heeftGedeeldPad||idForTab(decodeURIComponent(location.pathname.slice(1)))===route.tab;if(!validPath)url.pathname=`/${encodeURIComponent(tabSlug(tab))}`;commit(url,'replace')};
export const canonicalNavigationUrl=(target:TargetService,targetTab='',lang:CanonicalLang='uk')=>{if(isLokaalMultiHost())return lokaalServiceUrl(target,targetTab,lang,Boolean(targetTab)&&targetTab!==defaults[target]);if(isLokaal8091()){return `${location.origin}/?service=${encodeURIComponent(target)}${targetTab?`&tab=${encodeURIComponent(targetTab)}`:''}${lang?`&lang=${lang}`:''}`}return canonicalServiceUrl(target,targetTab,lang,Boolean(targetTab)&&targetTab!==defaults[target])};
export const rememberedTabForService=(target:TargetService,fallback='')=>{const path=lastPathForService(target);return path?rememberedTabForPath(target,path):(serviceTabs[target].includes(fallback)?fallback:defaults[target])};
export const railNavigationUrl=(target:TargetService,_fallbackTab='',lang:CanonicalLang='uk')=>{const path=lastPathForService(target);if(isLokaalMultiHost()){return path?lokaalServiceUrl(target,rememberedTabForPath(target,path),lang,true):lokaalServiceUrl(target,'',lang,false)}if(isLokaal8091()){const tab=path?rememberedTabForPath(target,path):'';return canonicalNavigationUrl(target,tab,lang)}return path?canonicalServiceUrl(target,rememberedTabForPath(target,path),lang,true):canonicalServiceUrl(target,'',lang,false)};
export const writeHubTab=(tab:HubTabId,lang:CanonicalLang,mode:'push'|'replace'='push')=>{if(isLokaal8091()){const url=new URL(location.href);clean(url);url.pathname='/';url.searchParams.set('service','hub');url.searchParams.set('tab',tab);if(lang)url.searchParams.set('lang',lang);rememberServicePath('hub',`/${encodeURIComponent(tab)}`);commit(url,mode);return}const url=new URL(isLokaalMultiHost()?lokaalServiceUrl('hub',tab,lang,true):canonicalServiceUrl('hub',tab,lang,true));clean(url);rememberServicePath('hub',`/${encodeURIComponent(tab)}`);commit(url,mode)};
export const writeLocalTab=(service:ServiceId,tab:string,lang:CanonicalLang,mode:'push'|'replace'='push')=>{const resolved=serviceTabs[service].includes(tab)?tab:defaults[service];if(isLokaal8091()){const url=new URL(location.href);clean(url);url.pathname='/';url.searchParams.set('service',service);url.searchParams.set('tab',resolved);if(lang)url.searchParams.set('lang',lang);rememberServicePath(service,`/${encodeURIComponent(resolved)}`);commit(url,mode);return}const url=new URL(isLokaalMultiHost()?lokaalServiceUrl(service,resolved,lang,true):canonicalServiceUrl(service,resolved,lang,true));if(service==='connect'){const periode=new URLSearchParams(location.search||'').get('periode')||'';if(/^\d{4}-(0[1-9]|1[0-2])$/.test(periode))url.searchParams.set('periode',periode)}clean(url);rememberServicePath(service,`/${encodeURIComponent(resolved)}`);commit(url,mode)};
export const canonicalServiceHosts=new Set(serviceIds.filter(id=>id!=='hub').map(id=>domains[id]));
export const productionServiceHost=()=>serviceForHostname();
