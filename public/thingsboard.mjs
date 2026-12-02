import { METRICS } from './model.mjs';
export const DEFAULT_KEYS = Object.freeze({wall_C:'wall_C',air_C:'air_C',humidity_pct:'humidity_pct',level_pct:'level_pct',pump:'pump',mode:'mode',flow_fault:'flow_fault',operator_stop:'operator_stop'});
export function configuration(input) {
  let url; try {url=new URL(input.server.trim());} catch {throw new Error('Alamat server tidak valid. Gunakan URL HTTPS ThingsBoard.');}
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/') throw new Error('Gunakan alamat dasar HTTPS, tanpa path, parameter, atau kredensial.');
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(input.device.trim())) throw new Error('Device ID harus UUID dari ThingsBoard, bukan device access token.');
  if(!['ApiKey','Bearer'].includes(input.authType))throw new Error('Pilih jenis autentikasi yang tersedia.');
  const token=input.token.trim();if(!token||/\s/.test(token))throw new Error('Isi API key atau JWT tanpa awalan Bearer/ApiKey.');
  const keys={...DEFAULT_KEYS,...input.keys};
  if(Object.values(keys).some(k=>typeof k!=='string'||! /^[a-zA-Z0-9_.-]{1,80}$/.test(k)))throw new Error('Nama key hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.');
  if(new Set(Object.values(keys)).size!==Object.values(keys).length)throw new Error('Setiap parameter harus memakai key yang berbeda.');
  return {server:url.origin,device:input.device.trim(),authType:input.authType,token,keys};
}
function numeric(value) {
  if(typeof value==='number')return Number.isFinite(value)?value:null;
  if(typeof value==='string'&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) {const n=Number(value);return Number.isFinite(n)?n:null;}
  return null;
}
function boolean(value) {return value===true||value==='true'?true:value===false||value==='false'?false:null;}
export function fromTelemetry(payload,keys=DEFAULT_KEYS) {
  if(!payload||typeof payload!=='object'||Array.isArray(payload))throw new Error('Respons telemetry bukan objek ThingsBoard.');
  const result={fieldTimestamps:{}};let newest=0;
  for(const [field,key] of Object.entries(keys)) {
    const entries=Array.isArray(payload[key])?payload[key]:[];
    const point=entries.filter(p=>p&&typeof p.ts==='number'&&Number.isFinite(p.ts)&&p.ts>0&&p.ts<=8640000000000000).sort((a,b)=>b.ts-a.ts)[0];
    const ts=point?.ts??0;result.fieldTimestamps[field]=ts;newest=Math.max(newest,ts);
    const value=point?.value;
    result[field]=field in METRICS?numeric(value):field==='mode'&&['AUTO','MANUAL'].includes(value)?value:field==='mode'?null:boolean(value);
  }
  result.timestamp=newest?new Date(newest).toISOString():null;
  return result;
}
export async function fetchLatest(config,{fetcher=fetch,signal}={}) {
  const url=new URL('/api/plugins/telemetry/DEVICE/'+config.device+'/values/timeseries',config.server);
  url.searchParams.set('keys',Object.values(config.keys).join(','));
  let response;
  try {response=await fetcher(url,{headers:{'X-Authorization':config.authType+' '+config.token},signal,credentials:'omit',cache:'no-store',redirect:'error'});} catch(e) {
    if(e.name==='AbortError')throw e;
    throw new Error('Server tidak dapat diakses. Periksa jaringan, HTTPS, dan izin CORS ThingsBoard untuk alamat dashboard ini.');
  }
  if(!response.ok){const e=new Error(({401:'Autentikasi ditolak atau kedaluwarsa. Masukkan API key/JWT yang masih berlaku.',403:'Akun tidak memiliki izin membaca perangkat ini.',404:'Perangkat atau endpoint tidak ditemukan. Periksa server dan Device ID.'})[response.status]||('ThingsBoard mengembalikan HTTP '+response.status+'. Akan dicoba lagi.'));e.status=response.status;throw e;}
  let payload;try{payload=await response.json();}catch{throw new Error('Server tidak mengembalikan JSON telemetry yang valid.');}
  return fromTelemetry(payload,config.keys);
}
