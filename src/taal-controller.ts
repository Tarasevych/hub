import {migrateLegacyPresentationStorage,readSharedPreferences,writeSharedPreferences} from './gedeelde-voorkeuren';


export type EcosystemLang='uk'|'nl';
const valid=(value:unknown):value is EcosystemLang=>value==='uk'||value==='nl';
const EXPLICIETE_TAAL_SLEUTEL='tsv-expliciete-taal';
const routeLanguage=():EcosystemLang|null=>{
  const value=new URLSearchParams(location.search).get('lang');
  if(valid(value))return value;
  try{const w=(typeof window!=='undefined'?(window as {__TSV_EXPLICIT_LANG__?:unknown}).__TSV_EXPLICIT_LANG__:undefined);if(valid(w))return w}catch{}
  try{const s=typeof sessionStorage!=='undefined'?sessionStorage.getItem(EXPLICIETE_TAAL_SLEUTEL):null;if(valid(s))return s}catch{}
  return null;
};
const browserLocale=():EcosystemLang=>typeof navigator!=='undefined'&&String(navigator.language||'').toLowerCase().startsWith('nl')?'nl':'uk';
const browserLast=():EcosystemLang|null=>{migrateLegacyPresentationStorage();const shared=readSharedPreferences().lang;return valid(shared)?shared:null};
export const hasExplicitTabLanguage=()=>Boolean(routeLanguage());
export const resolveInitialLanguage=():EcosystemLang=>routeLanguage()||browserLast()||browserLocale();
export const resolveAccountLanguage=(current:EcosystemLang,accountLanguage:unknown):EcosystemLang=>hasExplicitTabLanguage()?current:valid(accountLanguage)?accountLanguage:current;
export const persistBrowserLanguage=(lang:EcosystemLang)=>{writeSharedPreferences({lang});document.documentElement.lang=lang;try{if(typeof window!=='undefined')(window as {__TSV_EXPLICIT_LANG__?:unknown}).__TSV_EXPLICIT_LANG__=lang}catch{}try{if(typeof sessionStorage!=='undefined')sessionStorage.setItem(EXPLICIETE_TAAL_SLEUTEL,lang)}catch{}};
export const chooseExplicitLanguage=(lang:EcosystemLang)=>persistBrowserLanguage(lang);
