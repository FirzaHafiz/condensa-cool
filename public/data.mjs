import { METRICS } from './model.mjs';
export const FIELDS = [...Object.keys(METRICS),'pump','mode','flow_fault'];
export const FIELD_NAMES = {...Object.fromEntries(Object.entries(METRICS).map(([k,v])=>[k,v.label])),pump:'Pompa',mode:'Mode',flow_fault:'Gangguan aliran'};
export function pointValid(field,value){
  if(Object.hasOwn(METRICS,field)){const m=METRICS[field];return typeof value==='number'&&Number.isFinite(value)&&value>=m.min&&value<=m.max;}
  return field==='mode'?['AUTO','MANUAL'].includes(value):typeof value==='boolean';
}
export function recordsFromFrame(frame){
  if(!frame)return [];
  const fallback=Date.parse(frame.timestamp);
  return FIELDS.flatMap(field=>{
    const ts=frame.fieldTimestamps?frame.fieldTimestamps[field]:fallback;
    return Number.isFinite(ts)&&ts>0?[{ts,field,value:frame[field]??null,valid:pointValid(field,frame[field])}]:[];
  });
}
export function mergeRecords(existing,incoming,start,end){
  const index=new Map();
  for(const r of [...existing,...incoming])if(r&&FIELDS.includes(r.field)&&typeof r.ts==='number'&&Number.isFinite(r.ts)&&r.ts>=start&&r.ts<=end+5000)index.set(r.field+':'+r.ts,{...r,valid:pointValid(r.field,r.value)});
  return [...index.values()].sort((a,b)=>a.ts-b.ts||a.field.localeCompare(b.field)).slice(-14000);
}
export function groupRecords(records){
  const groups=new Map();
  for(const r of records){
    if(!groups.has(r.ts))groups.set(r.ts,{ts:r.ts,fields:{}});
    groups.get(r.ts).fields[r.field]=r;
  }
  return [...groups.values()].sort((a,b)=>b.ts-a.ts).map(g=>{
    const readings=Object.keys(METRICS).map(k=>g.fields[k]);
    const invalid=readings.some(p=>p&&!p.valid);
    const complete=readings.every(p=>p?.valid);
    return {...g,status:invalid?'invalid':complete?'valid':'partial'};
  });
}
export function recordsCSV(records,source='thingsboard'){
  const quote=value=>'"'+String(value).replaceAll('"','""')+'"';
  const rows=records.map(r=>{
    const value=pointValid(r.field,r.value)?r.value:'';
    return [new Date(r.ts).toISOString(),r.field,value,METRICS[r.field]?.unit||'',r.valid?'valid':'invalid',source].map(quote).join(',');
  });
  return '\ufefftimestamp_utc,parameter,value,unit,validation,source\r\n'+rows.join('\r\n');
}
