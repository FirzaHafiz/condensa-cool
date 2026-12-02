import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_KEYS,configuration,fromTelemetry,fetchLatest} from '../public/thingsboard.mjs';
import {validateFrame} from '../public/model.mjs';
const now=Date.parse('2026-10-29T14:00:00Z');
const input={server:'https://thingsboard.test',device:'12345678-1234-1234-1234-123456789abc',authType:'ApiKey',token:'test-only'};
const config=configuration(input);
const payload=()=>Object.fromEntries(Object.entries({wall_C:'35',air_C:'29',humidity_pct:'65',level_pct:'74.4',pump:'false',mode:'AUTO',flow_fault:'false',operator_stop:'false'}).map(([k,value])=>[k,[{ts:now,value}]]));
test('Membaca respons ThingsBoard string-number dan string-boolean',()=>{
 const frame=fromTelemetry(payload());const v=validateFrame(frame,now);
 assert.equal(v.allSensorsOK,true);assert.equal(v.pump,false);assert.equal(v.mode,'AUTO');assert.equal(v.operatorStop,false);assert.equal(frame.flow_fault,false);
});
test('Angka 0 dan boolean false tetap valid',()=>{
 const p=payload();p.level_pct[0].value='0';p.pump[0].value=false;
 const v=validateFrame(fromTelemetry(p),now);assert.equal(v.fields.level_pct.value,0);assert.equal(v.pump,false);
});
test('Timestamp berbeda: suhu lama tidak disegarkan kelembapan baru',()=>{
 const p=payload();p.wall_C[0].ts=now-20000;
 const v=validateFrame(fromTelemetry(p),now);assert.equal(v.fields.wall_C.value,null);assert.equal(v.fields.air_C.value,29);assert.equal(v.criticalOK,false);
});
test('Status pompa lama tidak disegarkan sensor baru',()=>{
 const p=payload();p.pump[0].ts=now-20000;p.mode[0].ts=now-20000;
 const v=validateFrame(fromTelemetry(p),now);assert.equal(v.pump,null);assert.equal(v.mode,null);
});
test('Operator stop boolean/string dikenali dan data lama ditolak',()=>{
 const p=payload();p.operator_stop=[{ts:now,value:'true'}];
 assert.equal(validateFrame(fromTelemetry(p),now).operatorStop,true);
 p.operator_stop[0].ts=now-20000;
 assert.equal(validateFrame(fromTelemetry(p),now).operatorStop,null);
 const q=payload();q.operator_stop[0].value=true;
 assert.equal(validateFrame(fromTelemetry(q),now).operatorStop,true);
});
test('Memilih data terbaru saat array tidak terurut',()=>{
 const p=payload();p.wall_C=[{ts:now-1000,value:'20'},{ts:now,value:'35'}];assert.equal(fromTelemetry(p).wall_C,35);
});
test('Key hilang, null, spasi, bool, NaN, heksadesimal tidak dianggap angka',()=>{
 for(const value of [null,undefined,'', ' ',true,'NaN','Infinity','0x20','35 C']){
 const p=payload();p.wall_C[0].value=value;assert.equal(fromTelemetry(p).wall_C,null);
 }assert.equal(validateFrame(fromTelemetry({}),now).allSensorsOK,false);
});
test('Timestamp hilang, string, negatif, Infinity ditolak',()=>{
 for(const ts of [null,'1700000000000',-1,Infinity,1e30]){
 const p=payload();p.wall_C[0].ts=ts;assert.equal(validateFrame(fromTelemetry(p),now).fields.wall_C.valid,false);
 }
});
test('Pemetaan key berbeda bekerja',()=>{
 const p=payload();p.temperature=p.wall_C;delete p.wall_C;
 assert.equal(fromTelemetry(p,{...DEFAULT_KEYS,wall_C:'temperature'}).wall_C,35);
});
test('Menolak base URL HTTP/path/kredensial/query',()=>{
 for(const server of ['http://thingsboard.test','https://thingsboard.test/api','https://x:y@thingsboard.test','https://thingsboard.test/?token=x','javascript:alert(1)']){
 assert.throws(()=>configuration({...input,server}));
 }
});
test('Menolak Device token sebagai Device ID, kredensial kosong, dan key ganda',()=>{
 assert.throws(()=>configuration({...input,device:'token'}));
 assert.throws(()=>configuration({...input,token:''}));
 assert.throws(()=>configuration({...input,keys:{air_C:'wall_C'}}));
});
test('GET berautentikasi sesuai kontrak tanpa token di URL',async()=>{
 let req;const result=await fetchLatest(config,{fetcher:async(url,options)=>{req={url:String(url),options};return new Response(JSON.stringify(payload()),{status:200});}});
 assert.equal(result.wall_C,35);assert.match(req.url,/\/api\/plugins\/telemetry\/DEVICE\/12345678-1234-1234-1234-123456789abc\/values\/timeseries\?keys=/);
 assert.doesNotMatch(req.url,/test-only/);assert.equal(req.options.headers['X-Authorization'],'ApiKey test-only');assert.equal(req.options.credentials,'omit');assert.equal(req.options.redirect,'error');
});
test('JWT menggunakan header Bearer',async()=>{
 await fetchLatest({...config,authType:'Bearer'},{fetcher:async(_,o)=>{assert.equal(o.headers['X-Authorization'],'Bearer test-only');return new Response('{}');}});
});
for(const status of [401,403,404,429,500])test('Pesan error HTTP '+status,async()=>{
 await assert.rejects(fetchLatest(config,{fetcher:async()=>new Response('{}',{status})}),e=>e.status===status);
});
test('Respons bukan JSON dan jaringan gagal menghasilkan pesan jelas',async()=>{
 await assert.rejects(fetchLatest(config,{fetcher:async()=>new Response('html')}),/JSON/);
 await assert.rejects(fetchLatest(config,{fetcher:async()=>{throw new TypeError('network');}}),/CORS/);
});
test('Abort request dipertahankan agar UI bisa menandai timeout',async()=>{
 await assert.rejects(fetchLatest(config,{fetcher:async()=>{throw new DOMException('Aborted','AbortError');}}),e=>e.name==='AbortError');
});
