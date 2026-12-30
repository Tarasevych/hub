import {createHash,randomBytes} from 'node:crypto';
import {db} from '../server/platform';
import {COOKIE_SCOPE, ECOSYSTEM_COOKIE, PUBLIC_DOMAIN, SERVICE_HOSTS} from './uitrol-identiteit';
import {handoffBindingVanBrowser, handoffBindingVoorAanmaken, metBindingCookie} from './overdracht-binding';

const HANDOFF_MS=120000;
const OWNER_SESSION_TABLE='owner_service_sessions_v1';
const OWNER_TAB_SESSION_TABLE='owner_tab_sessions_v1';
const OWNER_IDLE_MS=7*24*60*60*1000;
const OWNER_ABSOLUTE_MS=30*24*60*60*1000;
const SERVICE_ORIGINS={hub:`https://${SERVICE_HOSTS.hub}`,identity:`https://${SERVICE_HOSTS.identity}`,ai:`https://${SERVICE_HOSTS.ai}`,mail:`https://${SERVICE_HOSTS.mail}`,cloud:`https://${SERVICE_HOSTS.cloud}`,github:`https://${SERVICE_HOSTS.github}`,crm:`https://${SERVICE_HOSTS.crm}`,huis:`https://${SERVICE_HOSTS.huis}`,connect:`https://${SERVICE_HOSTS.connect}`,api:`https://${SERVICE_HOSTS.api}`,admin:`https://${SERVICE_HOSTS.admin}`,mcp:`https://${SERVICE_HOSTS.mcp}`} as const;
type ServiceId=keyof typeof SERVICE_ORIGINS;
type SessionMeta={grantId?:string;authenticatedAt?:number;absoluteExpiresAt?:number;authMethod?:string};
type SessionAuth={errorCode:string}|{user:{id:string;email?:string;name?:string;role?:string;status:string};session?:SessionMeta;tabSession?:SessionMeta|null};
const toPublicUser=(id:string,u:{email?:string;name?:string;role?:string;status?:string})=>({id,email:u.email||'',name:u.name||'',role:u.role||'',status:u.status||''});
type HandoffRecord={id:string;codeHash:string;userId:string;service:string;expiresAt:number;createdAt?:number;browserGrantId?:string;bindingHash?:string;sourceAuthenticatedAt?:number;sourceAbsoluteExpiresAt?:number;sourceAuthMethod?:string};
const OWNER_REVOCATION_TABLE='owner_revocation_state_v1';
/** Audit-fix 10: huidige intrekkingsstand (epoch + tijdstip) van een account; nieuwe sessies krijgen die epoch. */
async function intrekkingsstand(userId:string):Promise<{epoch:number;updatedAt:number}>{
  const{items}=await db.list<{epoch?:number;updatedAt?:number}>(OWNER_REVOCATION_TABLE,{filter:{userId}});
  let beste={epoch:0,updatedAt:0};
  for(const i of items)if(Number(i.epoch||0)>beste.epoch)beste={epoch:Number(i.epoch||0),updatedAt:Number(i.updatedAt||0)};
  return beste;
}

const sha=(value:string)=>createHash('sha256').update(value).digest('hex');
const headers=(event:Record<string,unknown>)=>{const raw=((event.headers||{})as Record<string,unknown>);const out:Record<string,string>={};for(const[key,value]of Object.entries(raw))out[key.toLowerCase()]=String(value||'');return out};
// Alleen de Host-header (server/start.ts verwijdert x-forwarded-host van de client).
const rawHostOf=(event:Record<string,unknown>)=>String(headers(event).host||'').trim().toLowerCase();
const hostOf=(event:Record<string,unknown>)=>{const raw=rawHostOf(event);if(raw.startsWith('[')){const i=raw.indexOf(']');return i>=0?raw.slice(0,i+1):raw;}return raw.split(':')[0];};
const portOfRawHost=(rawHost:string)=>{if(!rawHost)return'';if(rawHost.startsWith('[')){const i=rawHost.indexOf(']');return i>=0&&rawHost[i+1]===':'?rawHost.slice(i+2):'';}const parts=rawHost.split(':');return parts.length===2&&/^\d{1,5}$/.test(parts[1])?parts[1]:'';};
const asService=(value:unknown):ServiceId|null=>{const candidate=String(value||'') as ServiceId;return candidate in SERVICE_ORIGINS?candidate:null};
const lokaalSubService=(host:string):ServiceId|null=>{const suffix=host.endsWith('.localhost')?'.localhost':(PUBLIC_DOMAIN&&PUBLIC_DOMAIN!=='tarasevych.com'&&host.endsWith(`.${PUBLIC_DOMAIN}`)?`.${PUBLIC_DOMAIN}`:'');if(!suffix)return null;const sub=host.slice(0,-suffix.length);if(!sub||sub.includes('.'))return null;const match=Object.entries(SERVICE_ORIGINS).find(([,origin])=>new URL(origin).hostname.split('.')[0]===sub);return match?asService(match[0]):null;};
const LOKAAL_LOOPBACK_IPS=new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);
const LOKAAL_ECOSYSTEM_COOKIE=ECOSYSTEM_COOKIE.replace(/^__Secure-/,'');
const isLokaalKnownHost=(host:string)=>host==='127.0.0.1'||host==='localhost'||host==='[::1]'||Boolean(lokaalSubService(host));
const isExplicietHttpsHandoff=(h:Record<string,string>):boolean=>{
  const origin=String(h.origin||'').trim().toLowerCase();
  if(origin.startsWith('https://'))return true;
  if(origin.startsWith('http://'))return false;
  const referer=String(h.referer||h.referrer||'').trim().toLowerCase();
  if(referer.startsWith('https://'))return true;
  if(referer.startsWith('http://'))return false;
  return String(h['x-forwarded-proto']||'').trim().toLowerCase()==='https';
};
const isLokaalHandoffEvent=(event:Record<string,unknown>):boolean=>{
  if(process.env.MR_LOKAAL_VOORVERTONING!=='1')return false;
  const h=headers(event);
  if(h['cf-connecting-ip']||h['cf-ray'])return false;
  const host=hostOf(event);
  if(!isLokaalKnownHost(host))return false;
  if(PUBLIC_DOMAIN&&PUBLIC_DOMAIN!=='tarasevych.com'&&host.endsWith(`.${PUBLIC_DOMAIN}`)&&isExplicietHttpsHandoff(h))return false;
  const rc=(event.requestContext||{})as{http?:{sourceIp?:string}};
  const ip=String(rc.http?.sourceIp||'').trim().toLowerCase();
  return Boolean(ip&&LOKAAL_LOOPBACK_IPS.has(ip));
};
export const lokaalHandoffBindingHash=(event:Record<string,unknown>):string=>{
  const h=headers(event);
  const port=portOfRawHost(String(h.host||'').trim().toLowerCase());
  return sha(`lokaal-loopback-handoff:${port}:${String(h['user-agent']||'').slice(0,240)}`);
};
const serviceOfHost=(event:Record<string,unknown>,claimed:ServiceId|null=null):ServiceId|null=>{
  const prod=asService((Object.entries(SERVICE_ORIGINS).find(([,origin])=>new URL(origin).hostname===hostOf(event))||[])[0]||'');
  if(prod)return prod;
  if(!isLokaalHandoffEvent(event))return null;
  const h=hostOf(event);
  const sub=lokaalSubService(h);
  if(sub)return sub;
  if(h==='localhost')return claimed||'identity';
  if(h==='127.0.0.1'||h==='[::1]')return claimed||'hub';
  return null;
};
const lokaalTargetOrigin=(event:Record<string,unknown>,target:ServiceId):string=>{
  const raw=rawHostOf(event);
  const h=hostOf(event);
  if(h==='127.0.0.1'||h==='[::1]')return `http://${raw}`;
  const port=portOfRawHost(raw);
  const portPart=port?`:${port}`:'';
  if(PUBLIC_DOMAIN&&PUBLIC_DOMAIN!=='tarasevych.com'&&h.endsWith(`.${PUBLIC_DOMAIN}`)){
    const prefix=new URL(SERVICE_ORIGINS[target]).hostname.split('.')[0];
    return `http://${prefix}.${PUBLIC_DOMAIN}${portPart}`;
  }
  if(target==='identity')return `http://localhost${portPart}`;
  const prefix=new URL(SERVICE_ORIGINS[target]).hostname.split('.')[0];
  return `http://${prefix}.localhost${portPart}`;
};
const cookie=(token:string,maxAge:number,sessionId:string,lokaal=false)=>lokaal?`${LOKAAL_ECOSYSTEM_COOKIE}=${encodeURIComponent(`${sessionId}.${token}`)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`:`${ECOSYSTEM_COOKIE}=${encodeURIComponent(`${sessionId}.${token}`)}; ${COOKIE_SCOPE}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

export function createOwnerHandoffRoutes(deps:{
  requireSession:(event:Record<string,unknown>,body:unknown)=>Promise<SessionAuth>;
  respond:(data:unknown,status?:number)=>any;
  fail:(message:string,status?:number)=>any;
  audit:(userId:string,action:string,result:string,details?:Record<string,unknown>)=>Promise<unknown>;
  body:(body:unknown)=>Record<string,unknown>;
}){
  return{
    'POST /api/owner/session/handoff/create':[async(ctx: any)=>{
      const auth=await deps.requireSession(ctx.event,ctx.body);
      if('errorCode'in auth)return deps.fail(auth.errorCode,auth.errorCode.includes('EXPIRED')?410:401);
      const target=asService(deps.body(ctx.body).target);
      if(!target)return deps.fail('Unsupported target service',400);
      const magUitnodigingOpConnect=(auth.user.status==='pending'||auth.user.status==='new')&&target==='connect';
      if(auth.user.status!=='approved'&&target!=='identity'&&!magUitnodigingOpConnect)return deps.fail('Approved access required',403);
      const tab=String(deps.body(ctx.body).tab||'');
      const safeTab=/^[a-z][a-z0-9_-]{0,40}$/.test(tab)?tab:'';
      const code=randomBytes(32).toString('base64url');
      // Успадковуємо час первинної автентифікації, абсолютний TTL та метод входу вихідної сесії.
      const src=auth.tabSession||auth.session;
      const grantId=auth.session?.grantId||auth.tabSession?.grantId||'';
      const nowCreate=Date.now();
      const sourceAbsoluteExpiresAt=Number(src?.absoluteExpiresAt||0);
      if(sourceAbsoluteExpiresAt&&sourceAbsoluteExpiresAt<=nowCreate)return deps.fail('OWNER_SESSION_EXPIRED',410);
      const sourceAuthenticatedAt=Number(src?.authenticatedAt||nowCreate);
      const sourceAuthMethod=String(src?.authMethod||'unknown');
      // Login-CSRF: de code werkt alleen in de browser die hem aanmaakte (zie overdracht-binding.ts).
      const lokaal=isLokaalHandoffEvent(ctx.event);
      const binding=lokaal
        ? {bindingHash:handoffBindingVanBrowser(ctx.event)||lokaalHandoffBindingHash(ctx.event),setCookie:''}
        : handoffBindingVoorAanmaken(ctx.event);
      const[id]=await db.add('service_handoffs',[{
        codeHash:sha(code),
        userId:auth.user.id,
        service:target,
        expiresAt:nowCreate+HANDOFF_MS,
        createdAt:nowCreate,
        browserGrantId:grantId,
        bindingHash:binding.bindingHash,
        sourceAuthenticatedAt,
        sourceAbsoluteExpiresAt:sourceAbsoluteExpiresAt||nowCreate+OWNER_ABSOLUTE_MS,
        sourceAuthMethod,
      }]);
      if(!id)return deps.fail('Unable to create service handoff',500);
      const url=new URL(lokaal?`${lokaalTargetOrigin(ctx.event,target)}/`:SERVICE_ORIGINS[target]);
      if(lokaal){
        const h=hostOf(ctx.event);
        const rawDoelPad=String(deps.body(ctx.body).doelPad||'').trim();
        if(h==='127.0.0.1'||h==='[::1]'){
          url.searchParams.set('service',target);
          if(safeTab)url.searchParams.set('tab',safeTab);
        }else if(rawDoelPad.startsWith('/')&&!rawDoelPad.startsWith('//')&&!/[\u0000-\u001f\u007f]/.test(rawDoelPad)){
          try{
            const parsedPad=new URL(rawDoelPad,url.origin);
            if(parsedPad.origin===url.origin){
              parsedPad.searchParams.delete('handoff');
              url.pathname=parsedPad.pathname;
              url.search=parsedPad.search;
              url.hash=parsedPad.hash;
            }
          }catch{}
        }else if(safeTab){
          url.pathname=`/${encodeURIComponent(safeTab)}`;
        }
        url.searchParams.set('handoff',code);
      }else{
        url.searchParams.set('handoff',code);
        if(safeTab)url.searchParams.set('tab',safeTab);
      }
      await deps.audit(auth.user.id,'service_handoff_created','success',{service:target});
      return metBindingCookie(deps.respond({url:url.toString(),expiresInMs:HANDOFF_MS}),binding.setCookie);
    }],
    'POST /api/owner/session/handoff/redeem':[async(ctx: any)=>{
      // De service wordt uitsluitend door de host bepaald; een afwijkende body.service wordt geweigerd.
      const lokaal=isLokaalHandoffEvent(ctx.event);
      const claimed=asService(deps.body(ctx.body).service);
      const service=serviceOfHost(ctx.event,claimed);
      if(!service)return deps.fail('OWNER_SESSION_CONTEXT_REQUIRED',400);
      if(claimed&&claimed!==service)return deps.fail('OWNER_SESSION_ORIGIN_INVALID',403);
      const code=String(deps.body(ctx.body).code||'');
      if(!code)return deps.fail('OWNER_HANDOFF_INVALID',400);
      // Browserbinding (login-CSRF): zonder de bindingscookie van de aanmakende browser geen inwisseling.
      // De hash zit in het filter, zodat een vreemde browser de code ook niet verbruikt.
      const bindingHash=handoffBindingVanBrowser(ctx.event)||(lokaal?lokaalHandoffBindingHash(ctx.event):'');
      if(!bindingHash){await deps.audit('anonymous','owner.session.handoff.unbound','denied',{service});return deps.fail('OWNER_HANDOFF_BINDING_MISSING',401);}
      // Atomisch eenmalig: DELETE … RETURNING in één statement; een tweede (gelijktijdige) inwisseling vindt niets.
      const handoff=await db.takeOne<Omit<HandoffRecord,'id'>>('service_handoffs',{codeHash:sha(code),service,bindingHash}) as HandoffRecord|null;
      if(!handoff||handoff.expiresAt<=Date.now())return deps.fail('OWNER_HANDOFF_INVALID',401);
      const existing=await deps.requireSession(ctx.event,ctx.body);
      if(!('errorCode'in existing)&&existing.user.id===handoff.userId){
        await deps.audit(existing.user.id,'owner.session.handoff.reused','success',{service});
        return deps.respond({ok:true,reused:true,user:toPublicUser(existing.user.id,existing.user)});
      }
      // Geen stille accountwissel: een browser met een geldige sessie van een ánder account wisselt geen
      // handoff-code in (beperkt login-CSRF/sessiewissel via een ondergeschoven ?handoff=-link).
      if(!('errorCode'in existing))return deps.fail('OWNER_HANDOFF_ACCOUNT_MISMATCH',409);
      const[raw]=await db.get<{email:string;name?:string;role:string;status:string}>('users',[handoff.userId]);
      if(!raw)return deps.fail('OWNER_USER_NOT_FOUND',404);
      // Allowlist: для всіх сервісів, окрім identity та входу за сімейним запрошенням на connect, потрібен статус approved.
      const magUitnodigingOpConnect=(raw.status==='pending'||raw.status==='new')&&service==='connect';
      if(
        raw.status==='blocked'||
        raw.status==='deleted'||
        Number((raw as {retiredAt?:number}).retiredAt||0)>0||
        (raw.status!=='approved'&&service!=='identity'&&!magUitnodigingOpConnect)
      )return deps.fail('OWNER_HANDOFF_INVALID',401);
      // Audit-fix 10: echte revocationEpoch (vroeger 0) en geen inwisseling van codes van vóór "overal afmelden".
      const stand=await intrekkingsstand(handoff.userId);
      if(stand.updatedAt&&Number(handoff.createdAt||0)<=stand.updatedAt)return deps.fail('OWNER_HANDOFF_INVALID',401);
      const now=Date.now();
      const absoluteExpiresAt=Math.min(
        now+OWNER_ABSOLUTE_MS,
        Number(handoff.sourceAbsoluteExpiresAt||now+OWNER_ABSOLUTE_MS),
      );
      if(absoluteExpiresAt<=now)return deps.fail('OWNER_HANDOFF_INVALID',401);
      const idleExpiresAt=Math.min(now+OWNER_IDLE_MS,absoluteExpiresAt);
      const authenticatedAt=Math.min(now,Number(handoff.sourceAuthenticatedAt||now));
      const authMethod=String(handoff.sourceAuthMethod||'unknown');
      const token=randomBytes(32).toString('base64url');
      const effectieveOrigin=lokaal?`http://${rawHostOf(ctx.event)}`:SERVICE_ORIGINS[service];
      const sessionRecord={tokenHash:sha(token),userId:handoff.userId,service,sourceOrigin:effectieveOrigin,tabHash:sha('ecosystem'),grantId:handoff.browserGrantId||'',createdAt:now,authenticatedAt,lastSeenAt:now,idleExpiresAt,absoluteExpiresAt,rotation:0,version:1,revocationEpoch:stand.epoch,authMethod,scope:'ecosystem' as const};
      const[sessionId]=await db.add(OWNER_SESSION_TABLE,[sessionRecord]);
      if(!sessionId)return deps.fail('OWNER_SESSION_CREATE_FAILED',500);
      const tab=String(deps.body(ctx.body).tabContext||'');
      if(/^[a-f0-9]{48}$/.test(tab)){
        try{await db.add(OWNER_TAB_SESSION_TABLE,[{anchorSessionId:sessionId,tabHash:sha(tab),userId:handoff.userId,service,sourceOrigin:effectieveOrigin,grantId:handoff.browserGrantId||'',authMethod,status:'active',createdAt:now,authenticatedAt,lastSeenAt:now,idleExpiresAt,absoluteExpiresAt,revokedAt:0,revocationEpoch:stand.epoch}]);}catch{}
      }
      await deps.audit(handoff.userId,'owner.session.handoff.redeemed','success',{service,sessionId,sharedAcrossServices:true});
      // Явний перелік безпечних полів замість ...raw (запобігає витоку внутрішніх атрибутів користувача).
      const publicUser=toPublicUser(handoff.userId,raw);
      const maxAgeSec=Math.max(1,Math.floor((absoluteExpiresAt-now)/1000));
      return {statusCode:200,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Set-Cookie':cookie(token,maxAgeSec,sessionId,lokaal)},body:JSON.stringify({ok:true,user:publicUser})};
    }]
  };
}
