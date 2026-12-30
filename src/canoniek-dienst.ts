export type CanonicalService='hub'|'ai'|'mail'|'cloud'|'github'|'crm'|'huis'|'connect'|'identity'|'api'|'admin'|'mcp';
export type PublicService='hub'|'ai'|'mail'|'cloud'|'github'|'crm'|'huis'|'connect'|'mcp';
export type ServiceId=Exclude<CanonicalService,'hub'>;
export type CanonicalLang='uk'|'nl';
export type CanonicalRoute={service:CanonicalService;tab:string;lang:CanonicalLang;explicitLang?:string;host:string;path:string;pathTab?:string;production:boolean;/** pad is geen tabblad van deze dienst → 404-pagina (public/canonical-service.js) */onbekend?:boolean};
type Runtime={serviceIds:CanonicalService[];publicServiceIds:PublicService[];domains:Record<CanonicalService,string>;defaults:Record<CanonicalService,string>;tabs:Record<CanonicalService,readonly string[]>;isService:(value:unknown)=>boolean;serviceForHostname:(host?:string)=>CanonicalService|'';localSubdomainService?:(host?:string)=>CanonicalService|'';safeTab:(service:CanonicalService,value:unknown)=>string;resolve:()=>Omit<CanonicalRoute,'lang'>&{lang?:string;explicitLang?:string};canonicalUrl:(target:CanonicalService,tab?:string,lang?:CanonicalLang,options?:{explicitTab?:boolean})=>string;replaceLegacy:()=>boolean;idForTab:(v:unknown)=>string;tabSlug:(id:unknown)=>string};
declare global{interface Window{__TSV_CANONICAL_SERVICE__?:Runtime;__TSV_PARSE_PUBLIC_ROUTE__?:()=>CanonicalRoute;__TSV_ROUTE__?:CanonicalRoute}}
const SSR_SERVICE_IDS:CanonicalService[]=['hub','ai','mail','cloud','github','crm','huis','connect','identity','api','admin','mcp'];
const SSR_PUBLIC_SERVICE_IDS:PublicService[]=['hub','ai','mail','cloud','github','crm','huis','connect','mcp'];
const leesEigenPubliekDomein=():string=>{
  try{
    if(typeof document!=='undefined'&&typeof document.querySelector==='function'){
      const v=String(document.querySelector('meta[name="mr-public-domain"]')?.getAttribute('content')||'').trim().toLowerCase();
      if(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(v)&&v!=='tarasevych.com')return v;
    }
  }catch{}
  return'';
};
const SSR_STANDAARD_DOMAINS:Record<CanonicalService,string>={hub:'hub.tarasevych.com',ai:'ai.tarasevych.com',mail:'mail.tarasevych.com',cloud:'cloud.tarasevych.com',github:'github.tarasevych.com',crm:'crm.tarasevych.com',huis:'huis.tarasevych.com',connect:'connect.tarasevych.com',identity:'id.tarasevych.com',api:'api.tarasevych.com',admin:'admin.tarasevych.com',mcp:'mcp.tarasevych.com'};
const SSR_DOMAINS:Record<CanonicalService,string>=(()=>{
  const eigen=leesEigenPubliekDomein();
  if(!eigen)return SSR_STANDAARD_DOMAINS;
  return Object.fromEntries(Object.entries(SSR_STANDAARD_DOMAINS).map(([k,v])=>[k,`${v.split('.')[0]}.${eigen}`])) as Record<CanonicalService,string>;
})();
const SSR_DEFAULTS:Record<CanonicalService,string>={hub:'overview',ai:'workspace',mail:'inbox',cloud:'overview',github:'overview',crm:'overview',huis:'overview',connect:'overview',identity:'personalization',api:'access',admin:'overview',mcp:'overview'};
const SSR_TABS:Record<CanonicalService,readonly string[]>={hub:['overview','recent','tasks','calendar','notes','zoek','photos','integrations','sites'],ai:['workspace','agents','runs','workflows','telegram','verbindingen'],mail:['mailboxes','inbox','starred','snoozed','sent','drafts','archive','labels','accounts','local','unread','all','important','spam','trash','subscriptions','scheduled','settings','contacts'],cloud:['overview','files','shared','workspaces','capture','inbox','search','recent','calendar','photos','accounts','google','onedrive','dropbox'],github:['overview','repositories','code','issues','pulls','actions','releases','sync','projects','documentation','research','activity','accounts'],crm:['overview','klanten','overeenkomsten','tasks','inzichten','assistenten','koppelingen'],huis:['overview','rooms','devices','scenes','automations','security','energy','activity','integrations','assistant','settings','showroom','planner'],connect:['overview','devices','family','quota','node','history'],identity:['personalization','menu','themes','languages','widgets','melding','sharing','identity','account','sessions','methods','security','recovery','netwerken'],api:['verbindingen','vault','access','reconciliation'],admin:['overview','access','ai','contour','updates','apps','devices','sso','directories','roles','diagnostics','audit'],mcp:['overview','dashboard','services','tools','board','agents','apps','playground','traffic','connect','roadmap','download','verbindingen']};
const SSR_RUNTIME:Runtime={
  serviceIds:SSR_SERVICE_IDS,
  publicServiceIds:SSR_PUBLIC_SERVICE_IDS,
  domains:SSR_DOMAINS,
  defaults:SSR_DEFAULTS,
  tabs:SSR_TABS,
  isService:v=>SSR_SERVICE_IDS.includes(v as CanonicalService),
  serviceForHostname:(host='')=>Object.entries(SSR_DOMAINS).find(([,value])=>value===String(host).toLowerCase())?.[0] as CanonicalService|''||'',
  localSubdomainService:(host='')=>{const h=String(host||'').toLowerCase();if(!h.endsWith('.localhost'))return'';const sub=h.slice(0,-'.localhost'.length);if(!sub||sub.includes('.'))return'';return Object.entries(SSR_DOMAINS).find(([,value])=>value.split('.')[0]===sub)?.[0] as CanonicalService|''||'';},
  safeTab:(service,value)=>{const v=String(value||'');return SSR_TABS[service]?.includes(v)?v:SSR_DEFAULTS[service]||SSR_DEFAULTS.hub;},
  resolve:()=>({service:'hub',tab:'overview',host:'',path:'/',pathTab:'',production:false}),
  canonicalUrl:(target,tab='',_lang='uk',options)=>{const service=SSR_SERVICE_IDS.includes(target)?target:'hub';const resolved=SSR_TABS[service]?.includes(tab)?tab:SSR_DEFAULTS[service]||SSR_DEFAULTS.hub;return `https://${SSR_DOMAINS[service]}/${options?.explicitTab?encodeURIComponent(resolved):''}`;},
  replaceLegacy:()=>false,
  idForTab:v=>String(v||''),
  tabSlug:id=>String(id||''),
};
const runtime=()=>{if(typeof window==='undefined')return SSR_RUNTIME;const value=window.__TSV_CANONICAL_SERVICE__;if(!value)throw new Error('CANONICAL_SERVICE_RUNTIME_MISSING');return value};
export const serviceIds=runtime().serviceIds;
export const publicServiceIds=runtime().publicServiceIds;
export const domains=runtime().domains;
export const defaults=runtime().defaults;
export const serviceTabs=runtime().tabs;
export const serviceForHostname=(host=location.hostname)=>runtime().serviceForHostname(host);
export const localSubdomainService=(host=typeof location!=='undefined'?location.hostname:'')=>runtime().localSubdomainService?.(host)||'';
export const resolveCanonicalRoute=():CanonicalRoute=>{const route=runtime().resolve();const documentLang=typeof document!=='undefined'&&document.documentElement?.lang==='nl'?'nl':'uk';const lang:CanonicalLang=route.explicitLang==='nl'?'nl':route.explicitLang==='uk'?'uk':documentLang;return{...route,lang} as CanonicalRoute};
export const canonicalServiceUrl=(target:CanonicalService,tab='',lang:CanonicalLang='uk',explicitTab=Boolean(tab))=>runtime().canonicalUrl(target,tab,lang,{explicitTab});
export const replaceLegacyProductionUrl=()=>runtime().replaceLegacy();
// Slug-laag (Правило 0): id↔Nederlandse slug in de URL; de views gebruiken de id.
export const idForTab=(v:unknown)=>runtime().idForTab(v);
export const tabSlug=(id:unknown)=>runtime().tabSlug(id);
