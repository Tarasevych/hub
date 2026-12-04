#!/usr/bin/env node
// Скрипт аудиту кнопок та посилань сайту tarasevych.com
// Аналізує всі .tsx/.ts файли, знаходить canonicalServiceUrl виклики, href, onClick навігацію
// та перевіряє їх на актуальність відповідно до canonical-service.js
//
// Використання: node scripts/audit/audit-knoppen.js
// Запускати з кореня репозиторію (де знаходиться директорія src/)

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');

// Конфігурація сервісів з canonical-service.js
const SERVICES = {
  hub: { domain: 'hub.tarasevych.com', default: 'overview', tabs: ['overview','recent','tasks','calendar','notes','zoek','photos'] },
  ai: { domain: 'ai.tarasevych.com', default: 'workspace', tabs: ['workspace','agents','runs','workflows','verbindingen'] },
  mail: { domain: 'mail.tarasevych.com', default: 'inbox', tabs: ['inbox','starred','snoozed','sent','drafts','archive','labels','accounts','local','unread','all','important','spam','trash','subscriptions','scheduled','settings','contacts'] },
  cloud: { domain: 'cloud.tarasevych.com', default: 'overview', tabs: ['overview','files','workspaces','capture','inbox','search','recent','calendar','photos','accounts','google','onedrive','dropbox'] },
  github: { domain: 'github.tarasevych.com', default: 'overview', tabs: ['overview','repositories','projects','documentation','research','accounts','activity'] },
  huis: { domain: 'huis.tarasevych.com', default: 'overview', tabs: ['overview','rooms','devices','scenes','automations','security','energy','activity','integrations','assistant','settings','showroom','planner'] },
  identity: { domain: 'id.tarasevych.com', default: 'personalization', tabs: ['personalization','menu','themes','languages','widgets','sharing','identity','account','sessions','methods','security','recovery'] },
  api: { domain: 'api.tarasevych.com', default: 'access', tabs: ['verbindingen','vault','access','reconciliation'] },
  admin: { domain: 'admin.tarasevych.com', default: 'overview', tabs: ['overview','access','ai','contour','updates','apps','devices','sso','directories','roles','diagnostics','audit'] },
  mcp: { domain: 'mcp.tarasevych.com', default: 'overview', tabs: ['overview','dashboard','services','tools','board','agents','apps','playground','traffic','connect','roadmap','download','verbindingen'] }
};

const TAB_SLUG = { overview:'overzicht',tasks:'taken',calendar:'agenda',notes:'notities',workspace:'werkgebied',agents:'agenten',runs:'processen',workflows:'werkstromen',inbox:'postvak-in',starred:'met-ster',snoozed:'uitgesteld',sent:'verzonden',drafts:'concepten',labels:'etiketten',local:'prive',unread:'ongelezen',all:'alles',trash:'prullenbak',scheduled:'gepland',settings:'instellingen',subscriptions:'abonnementen',contacts:'contacten',archive:'archief',important:'belangrijk',workspaces:'werkruimtes',capture:'vastleggen',search:'zoeken',photos:'fotos',projects:'projecten',research:'onderzoek',activity:'activiteit',documentation:'documentatie',themes:'themas',languages:'talen',widgets:'blokken',sharing:'delen',identity:'identiteit',sessions:'sessies',methods:'aanmeldmethoden',security:'beveiliging',recovery:'herstel',personalization:'personalisatie',vault:'kluis',access:'toegang',reconciliation:'afstemming',devices:'apparaten',directories:'mappen',roles:'rollen',diagnostics:'diagnostiek',services:'diensten',tools:'hulpmiddelen',board:'bord',playground:'zandbak',traffic:'verkeer',connect:'verbinden',roadmap:'routekaart',download:'downloaden',files:'bestanden',rooms:'kamers',scenes:'scenes',automations:'automatiseringen',energy:'energie',integrations:'integraties',assistant:'assistent',showroom:'showroom',planner:'planner' };
const LEGACY_ALIAS = { connections:'verbindingen',oauth:'access',webhooks:'access',events:'access',gebeurtenissen:'access',logs:'access',logboeken:'access',import:'access',importeren:'access' };
const SLUG_TO_ID = {}; for (const k in TAB_SLUG) SLUG_TO_ID[TAB_SLUG[k]] = k;

function idForTab(v) { const x = String(v||''); return SLUG_TO_ID[x] || LEGACY_ALIAS[x] || x; }
function collectFiles(dir, ext=['.tsx','.ts']) { const r=[]; for(const i of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,i.name);if(i.isDirectory()){if(i.name==='node_modules'||i.name==='.git')continue;r.push(...collectFiles(f,ext));}else if(ext.some(e=>i.name.endsWith(e)))r.push(f);} return r; }
function isValidTab(s,t){if(!SERVICES[s])return false;if(!t)return true;return SERVICES[s].tabs.includes(idForTab(t));}
function checkDirectDomainLink(sub,path){const m={hub:'hub',ai:'ai',mail:'mail',cloud:'cloud',github:'github',huis:'huis',id:'identity',api:'api',admin:'admin',mcp:'mcp'};const s=m[sub];if(!s)return{valid:false,reason:`Невідомий піддомен: ${sub}.tarasevych.com`};if(path==='/'||path==='')return{valid:true,service:s,tab:SERVICES[s].default};const pt=path.replace(/^\//,'').split('/')[0].split('?')[0].split('#')[0];if(!pt)return{valid:true,service:s,tab:SERVICES[s].default};const id=idForTab(decodeURIComponent(pt));if(SERVICES[s].tabs.includes(id))return{valid:true,service:s,tab:id};if(LEGACY_ALIAS[pt])return{valid:false,reason:`Legacy alias "${pt}" → має бути "${TAB_SLUG[LEGACY_ALIAS[pt]]}"`,service:s,suggested:`/${TAB_SLUG[LEGACY_ALIAS[pt]]}`};return{valid:false,reason:`Невідомий tab "${pt}" для сервісу ${s}`,service:s};}

function auditFiles(files){
  const results={summary:{totalFiles:files.length,totalButtons:0,validButtons:0,invalidButtons:0,warnings:0},byService:{},issues:[],validLinks:[]};
  for(const file of files){
    const relPath=path.relative(ROOT,file);
    const content=fs.readFileSync(file,'utf8');
    const patterns=[
      {regex:/canonicalServiceUrl\s*\(\s*['"]([^'"]+)['"](?:\s*,\s*['"]([^'"]*)['"])?/g,type:'canonicalServiceUrl'},
      {regex:/canonicalNavigationUrl\s*\(\s*['"]([^'"]+)['"](?:\s*,\s*['"]([^'"]*)['"])?/g,type:'canonicalNavigationUrl'},
      {regex:/railNavigationUrl\s*\(\s*['"]([^'"]+)['"]/g,type:'railNavigationUrl'}
    ];
    for(const{regex,type}of patterns){let m;while((m=regex.exec(content))!==null){results.summary.totalButtons++;const s=m[1],t=m[2]||'';if(type==='railNavigationUrl'){if(SERVICES[s]){results.summary.validButtons++;results.validLinks.push({file:relPath,type,service:s});}else{results.summary.invalidButtons++;results.issues.push({file:relPath,type,service:s,reason:`Невідомий сервіс: "${s}"`});}}else{if(isValidTab(s,t)){results.summary.validButtons++;results.validLinks.push({file:relPath,type,service:s,tab:t});}else{results.summary.invalidButtons++;results.issues.push({file:relPath,type,service:s,tab:t,reason:SERVICES[s]?`Tab "${t}" не існує для сервісу "${s}"`:`Невідомий сервіс: "${s}"`});}}}}
    let m;const dl=/https?:\/\/([a-z]+)\.tarasevych\.com(\/[^\s'"`]*)?/g;while((m=dl.exec(content))!==null){results.summary.totalButtons++;const c=checkDirectDomainLink(m[1],m[2]||'/');if(c.valid){results.summary.validButtons++;results.validLinks.push({file:relPath,type:'directDomainLink',url:`https://${m[1]}.tarasevych.com${m[2]||'/'}`,service:c.service,tab:c.tab});}else{results.summary.invalidButtons++;results.issues.push({file:relPath,type:'directDomainLink',url:`https://${m[1]}.tarasevych.com${m[2]||'/'}`,reason:c.reason,suggested:c.suggested});}}
  }
  for(const s in SERVICES){results.byService[s]={domain:SERVICES[s].domain,tabs:SERVICES[s].tabs,validLinks:results.validLinks.filter(l=>l.service===s).length,issues:results.issues.filter(i=>i.service===s).length};}
  return results;
}

console.log('🔍 Початок аудиту кнопок та посилань...\n');
const files=collectFiles(SRC_DIR);
console.log(`📁 Знайдено ${files.length} файлів .tsx/.ts для аналізу\n`);
const results=auditFiles(files);
console.log('═══════════════════════════════════════════════════════════');
console.log('📊 ЗВЕДЕННЯ АУДИТУ');
console.log('═══════════════════════════════════════════════════════════');
console.log(`Всього файлів: ${results.summary.totalFiles}`);
console.log(`Всього кнопок/посилань: ${results.summary.totalButtons}`);
console.log(`✅ Валідних: ${results.summary.validButtons}`);
console.log(`❌ Невалідних: ${results.summary.invalidButtons}\n`);
console.log('═══════════════════════════════════════════════════════════');
console.log('📋 СТАТУС ПО СЕРВІСАХ');
console.log('═══════════════════════════════════════════════════════════');
for(const[s,i]of Object.entries(results.byService)){const st=i.issues===0?'✅':'⚠️';console.log(`${st} ${s.padEnd(10)} (${i.domain.padEnd(25)}) валідних: ${String(i.validLinks).padStart(4)}, проблем: ${i.issues}`);}
if(results.issues.length>0){console.log('\n═══════════════════════════════════════════════════════════\n❌ ПРОБЛЕМИ\n═══════════════════════════════════════════════════════════');results.issues.forEach((issue,i)=>{console.log(`\n${i+1}. [${issue.type}] ${issue.file}`);if(issue.url)console.log(`   URL: ${issue.url}`);if(issue.service)console.log(`   Сервіс: ${issue.service}`);if(issue.tab)console.log(`   Tab: ${issue.tab}`);console.log(`   Причина: ${issue.reason}`);if(issue.suggested)console.log(`   Рекомендуємо: ${issue.suggested}`);});}
