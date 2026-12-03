import { configuration, DEFAULT_KEYS, fromTelemetry } from '../public/thingsboard.mjs';
import { METRICS } from '../public/model.mjs';

export const HISTORY_LIMIT = 2000;
export const WINDOWS = [900000,3600000,21600000,86400000];
const SESSION_SECONDS = 8*60*60;
const encoder = new TextEncoder();
const attempts = new Map();
const responseHeaders = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json = (body,status=200,headers={}) => new Response(JSON.stringify(body),{status,headers:{...responseHeaders,...headers}});
class ApiError extends Error { constructor(code,message,status=500){super(message);this.code=code;this.status=status;} }

export function runtimeConfig(env={}) {
  const missing = [];
  if(!env.THINGSBOARD_URL)missing.push('THINGSBOARD_URL');
  if(!env.THINGSBOARD_DEVICE_ID)missing.push('THINGSBOARD_DEVICE_ID');
  if(!env.THINGSBOARD_API_KEY&&!env.THINGSBOARD_JWT)missing.push('THINGSBOARD_API_KEY atau THINGSBOARD_JWT');
  if(!env.DASHBOARD_PASSWORD||env.DASHBOARD_PASSWORD.length<12)missing.push('DASHBOARD_PASSWORD (minimal 12 karakter)');
  if(!env.SESSION_SECRET||env.SESSION_SECRET.length<32)missing.push('SESSION_SECRET (minimal 32 karakter)');
  let config=null;
  if(!missing.length){
    try {
      const keys=env.THINGSBOARD_KEY_MAP?JSON.parse(env.THINGSBOARD_KEY_MAP):DEFAULT_KEYS;
      if(!keys||typeof keys!=='object'||Array.isArray(keys)||Object.keys(keys).some(k=>!Object.hasOwn(DEFAULT_KEYS,k)))throw new Error();
      config=configuration({server:env.THINGSBOARD_URL,device:env.THINGSBOARD_DEVICE_ID,token:env.THINGSBOARD_API_KEY||env.THINGSBOARD_JWT,authType:env.THINGSBOARD_API_KEY?'ApiKey':'Bearer',keys});
    }catch {missing.push('Konfigurasi ThingsBoard tidak valid');}
  }
  return {configured:missing.length===0,missing,config,deviceName:String(env.DEVICE_NAME||'Condensa-Cool CC-01').slice(0,80)};
}
function base64url(bytes){let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');}
function unbase64url(value){const s=atob(value.replaceAll('-','+').replaceAll('_','/'));return Uint8Array.from(s,c=>c.charCodeAt(0));}
async function signingKey(env){return crypto.subtle.importKey('raw',encoder.encode(env.SESSION_SECRET+':'+env.DASHBOARD_PASSWORD),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
export async function createSession(env,now=Date.now()){
  const payload=base64url(encoder.encode(JSON.stringify({exp:Math.floor(now/1000)+SESSION_SECONDS,nonce:base64url(crypto.getRandomValues(new Uint8Array(12)))})));
  const sig=await crypto.subtle.sign('HMAC',await signingKey(env),encoder.encode(payload));return payload+'.'+base64url(new Uint8Array(sig));
}
export async function authenticated(request,env,now=Date.now()){
  if(!env.SESSION_SECRET||!env.DASHBOARD_PASSWORD)return false;
  const token=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('cc_session='))?.slice(11);
  if(!token||token.length>1000)return false;
  try {
    const [payload,signature,...rest]=token.split('.');if(rest.length||!signature)return false;
    const valid=await crypto.subtle.verify('HMAC',await signingKey(env),unbase64url(signature),encoder.encode(payload));
    if(!valid)return false;
    const data=JSON.parse(new TextDecoder().decode(unbase64url(payload)));
    return typeof data.exp==='number'&&data.exp>now/1000&&data.exp<=now/1000+SESSION_SECONDS+5;
  }catch{return false;}
}
function sessionCookie(value,request,age=SESSION_SECONDS){return 'cc_session='+value+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(new URL(request.url).protocol==='https:'?'; Secure':'');}
async function samePassword(a,b){
  const digest=x=>crypto.subtle.digest('SHA-256',encoder.encode(x));
  const [x,y]=await Promise.all([digest(a),digest(b)]);let diff=0;
  const l=new Uint8Array(x),r=new Uint8Array(y);for(let i=0;i<l.length;i++)diff|=l[i]^r[i];return diff===0;
}
function checkOrigin(request){
  const origin=request.headers.get('origin');
  if((origin&&origin!==new URL(request.url).origin)||request.headers.get('sec-fetch-site')==='cross-site')throw new ApiError('ORIGIN_REJECTED','Permintaan harus berasal dari dashboard ini.',403);
}
async function requestBody(request){
  if(!request.headers.get('content-type')?.startsWith('application/json'))throw new ApiError('INVALID_BODY','Format permintaan harus JSON.',400);
  if(Number(request.headers.get('content-length')||0)>2048)throw new ApiError('INVALID_BODY','Permintaan terlalu besar.',413);
  const text=await request.text();if(text.length>2048)throw new ApiError('INVALID_BODY','Permintaan terlalu besar.',413);
  try{return JSON.parse(text);}catch{throw new ApiError('INVALID_BODY','Format JSON tidak valid.',400);}
}
async function upstream(config,params,fetcher){
  const url=new URL('/api/plugins/telemetry/DEVICE/'+config.device+'/values/timeseries',config.server);
  url.searchParams.set('keys',Object.values(config.keys).join(','));
  for(const [key,value] of Object.entries(params))url.searchParams.set(key,String(value));
  let response;
  try {response=await fetcher(url,{headers:{'X-Authorization':config.authType+' '+config.token},signal:AbortSignal.timeout(8000),redirect:'error',credentials:'omit',cache:'no-store'});}
  catch {throw new ApiError('THINGSBOARD_UNREACHABLE','ThingsBoard belum dapat dijangkau. Periksa alamat server dan jaringan.',502);}
  if(response.status===401||response.status===403)throw new ApiError('THINGSBOARD_AUTH','ThingsBoard menolak kredensial atau izin perangkat. Periksa konfigurasi server.',502);
  if(response.status===404)throw new ApiError('DEVICE_NOT_FOUND','Perangkat ThingsBoard tidak ditemukan. Periksa Device ID pada server.',502);
  if(response.status===429)throw new ApiError('THINGSBOARD_LIMIT','Batas permintaan ThingsBoard tercapai. Coba lagi sebentar.',503);
  if(!response.ok)throw new ApiError('THINGSBOARD_ERROR','ThingsBoard sedang bermasalah. Data terakhir tetap ditandai sesuai waktunya.',502);
  const text=await response.text();
  if(text.length>4*1024*1024)throw new ApiError('INVALID_RESPONSE','Respons ThingsBoard terlalu besar.',502);
  let payload;try{payload=JSON.parse(text);}catch{throw new ApiError('INVALID_RESPONSE','Respons ThingsBoard bukan data telemetry yang valid.',502);}
  if(!payload||typeof payload!=='object'||Array.isArray(payload))throw new ApiError('INVALID_RESPONSE','Respons ThingsBoard bukan objek telemetry.',502);
  return payload;
}
async function sendPumpRpc(config,enabled,fetcher){
  const url=new URL('/api/rpc/oneway/'+config.device,config.server);
  let response;
  try {
    response=await fetcher(url,{
      method:'POST',
      headers:{'X-Authorization':config.authType+' '+config.token,'Content-Type':'application/json'},
      body:JSON.stringify({method:'setPumpEnabled',params:{enabled},timeout:5000}),
      signal:AbortSignal.timeout(8000),redirect:'error',credentials:'omit',cache:'no-store'
    });
  } catch {throw new ApiError('THINGSBOARD_UNREACHABLE','ThingsBoard belum menjawab. Status perintah belum pasti; periksa status pompa sebelum mencoba lagi.',502);}
  if(response.status===401||response.status===403)throw new ApiError('THINGSBOARD_RPC_AUTH','ThingsBoard menolak perintah. API key/JWT perlu izin RPC untuk perangkat ini.',502);
  if(response.status===404)throw new ApiError('DEVICE_NOT_FOUND','Perangkat ThingsBoard tidak ditemukan. Periksa Device ID pada server.',502);
  if(response.status===429)throw new ApiError('THINGSBOARD_LIMIT','Batas permintaan ThingsBoard tercapai. Coba lagi sebentar.',503);
  if(response.status===504)throw new ApiError('DEVICE_OFFLINE','ThingsBoard tidak menemukan sesi aktif perangkat. Perintah tidak terkirim; data dashboard mungkin berasal dari pembacaan terakhir. Periksa koneksi ESP32.',503);
  if(!response.ok)throw new ApiError('THINGSBOARD_ERROR','Perintah belum dapat dipastikan. Periksa status pompa sebelum mencoba lagi.',502);
}
function sampleValid(field,value){
  if(field in METRICS){const s=METRICS[field];return typeof value==='number'&&Number.isFinite(value)&&value>=s.min&&value<=s.max;}
  return field==='mode'?['AUTO','MANUAL'].includes(value):typeof value==='boolean';
}
export function historyRecords(payload,keys,start,end){
  const records=[];let truncated=false;
  for(const [field,key] of Object.entries(keys)){
    const points=Array.isArray(payload[key])?payload[key]:[];if(points.length>=HISTORY_LIMIT)truncated=true;
    const seen=new Set();
    for(const p of points){
      if(!p||typeof p.ts!=='number'||!Number.isFinite(p.ts)||p.ts<start||p.ts>end+5000||seen.has(p.ts))continue;
      seen.add(p.ts);
      const frame=fromTelemetry({[key]:[p]},keys),value=frame[field];
      records.push({ts:p.ts,field,value,valid:sampleValid(field,value)});
    }
  }
  records.sort((a,b)=>a.ts-b.ts||a.field.localeCompare(b.field));
  return {records,truncated};
}
export async function handleApi(request,env={},options={}){
  const now=options.now??Date.now(),fetcher=options.fetcher??fetch;
  const path=new URL(request.url).pathname;
  const allowed={'/api/status':'GET','/api/login':'POST','/api/logout':'POST','/api/latest':'GET','/api/history':'GET','/api/pump':'POST'};
  try{
    if(!(path in allowed))throw new ApiError('NOT_FOUND','Endpoint tidak ditemukan.',404);
    if(request.method!==allowed[path])return json({error:{code:'METHOD_NOT_ALLOWED',message:'Metode tidak tersedia.'}},405,{Allow:allowed[path]});
    const state=runtimeConfig(env);
    if(path==='/api/status')return json({configured:state.configured,missing:state.missing,authenticated:await authenticated(request,env,now),deviceName:state.deviceName,pollIntervalMs:5000,historyLimit:HISTORY_LIMIT,readOnly:false,control:true});
    if(path==='/api/logout'){checkOrigin(request);return json({ok:true},200,{'Set-Cookie':sessionCookie('',request,0)});}
    if(!state.configured)throw new ApiError('SETUP_REQUIRED','Koneksi perangkat belum dikonfigurasi pada server. Mode demo tetap tersedia.',503);
    if(path==='/api/login'){
      checkOrigin(request);
      const ip=request.headers.get('cf-connecting-ip')||request.headers.get('x-real-ip')||'unknown';
      if(attempts.size>1000)for(const [k,v] of attempts)if(now-v.at>60000)attempts.delete(k);
      const bucket=attempts.get(ip);
      if(bucket&&now-bucket.at<60000&&bucket.count>=8)return json({error:{code:'TOO_MANY_ATTEMPTS',message:'Terlalu banyak percobaan. Tunggu satu menit.'}},429,{'Retry-After':'60'});
      const body=await requestBody(request);
      if(typeof body?.password!=='string'||!await samePassword(body.password,env.DASHBOARD_PASSWORD)){
        const v=bucket&&now-bucket.at<60000?bucket:{at:now,count:0};v.count++;attempts.set(ip,v);
        throw new ApiError('LOGIN_FAILED','Kata sandi dashboard tidak sesuai.',401);
      }
      attempts.delete(ip);
      return json({ok:true},200,{'Set-Cookie':sessionCookie(await createSession(env,now),request)});
    }
    if(!await authenticated(request,env,now))throw new ApiError('LOGIN_REQUIRED','Masuk untuk melihat data perangkat.',401);
    if(path==='/api/pump'){
      checkOrigin(request);
      const body=await requestBody(request);
      if(typeof body?.enabled!=='boolean')throw new ApiError('INVALID_COMMAND','Nilai enabled harus boolean.',400);
      await sendPumpRpc(state.config,body.enabled,fetcher);
      return json({ok:true,enabled:body.enabled});
    }
    if(path==='/api/latest'){
      const payload=await upstream(state.config,{},fetcher);
      return json({frame:fromTelemetry(payload,state.config.keys),fetchedAt:new Date(now).toISOString(),deviceName:state.deviceName});
    }
    const window=Number(new URL(request.url).searchParams.get('window')||900000);
    if(!WINDOWS.includes(window))throw new ApiError('INVALID_RANGE','Pilih rentang waktu yang tersedia.',400);
    const start=now-window;
    const payload=await upstream(state.config,{startTs:start,endTs:now,limit:HISTORY_LIMIT,agg:'NONE',orderBy:'DESC'},fetcher);
    return json({...historyRecords(payload,state.config.keys,start,now),start,end:now,limitPerKey:HISTORY_LIMIT});
  }catch(e){
    return json({error:{code:e instanceof ApiError?e.code:'INTERNAL_ERROR',message:e instanceof ApiError?e.message:'Permintaan belum dapat diproses. Coba kembali.'}},e instanceof ApiError?e.status:500);
  }
}
