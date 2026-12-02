import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFrame, PumpController, makeFrame, csv, STALE_MS } from '../public/model.mjs';
const now=Date.parse('2026-10-29T14:00:00Z');
const valid=()=>makeFrame('normal',now,0);
test('Data normal: empat parameter valid, tipe pompa boolean dikenali',()=>{
 const r=validateFrame(valid(),now); assert.equal(r.allSensorsOK,true); assert.equal(r.pumpValid,true); assert.equal(r.pump,false);
});
test('Nilai 0 bukan data kosong',()=>{
 const f={...valid(),wall_C:0,air_C:0,humidity_pct:0,level_pct:0};const r=validateFrame(f,now);
 assert.equal(r.allSensorsOK,true);for(const x of Object.values(r.fields))assert.equal(x.value,0);
});
for(const [label,value] of [['null',null],['undefined',undefined],['NaN',NaN],['Infinity',Infinity],['string angka','35'],['string kosong',''],['boolean',true]]) {
 test(`Menolak ${label} sebagai pembacaan suhu`,()=>{
  const r=validateFrame({...valid(),wall_C:value},now);assert.equal(r.fields.wall_C.valid,false);assert.equal(r.fields.wall_C.value,null);assert.equal(r.criticalOK,false);
 });
}
test('Kelembapan di bawah 0 dan di atas 100 ditolak',()=>{
 for(const x of [-1,101])assert.equal(validateFrame({...valid(),humidity_pct:x},now).fields.humidity_pct.valid,false);
});
test('Level di luar 0–100 ditolak',()=>{
 for(const x of [-.1,100.1])assert.equal(validateFrame({...valid(),level_pct:x},now).fields.level_pct.valid,false);
});
test('Nilai batas sensor tetap diterima',()=>{
 const r=validateFrame({...valid(),wall_C:85,air_C:-40,humidity_pct:100,level_pct:100},now);assert.equal(r.allSensorsOK,true);
});
test('Data lebih tua dari 15 detik disembunyikan',()=>{
 const r=validateFrame({...valid(),timestamp:new Date(now-STALE_MS-1).toISOString()},now);
 assert.equal(r.fresh,false);assert.equal(r.pumpValid,false);assert.ok(Object.values(r.fields).every(x=>x.value===null));
});
test('Data tepat 15 detik masih diterima',()=>assert.equal(validateFrame({...valid(),timestamp:new Date(now-STALE_MS).toISOString()},now).fresh,true));
test('Waktu tidak valid dan waktu terlalu jauh di masa depan ditolak',()=>{
 for(const timestamp of ['invalid',null,new Date(now+6000).toISOString()])assert.equal(validateFrame({...valid(),timestamp},now).fresh,false);
});
test('Payload bukan objek ditangani tanpa crash',()=>{
 for(const f of [null,undefined,[],1,'x'])assert.equal(validateFrame(f,now).allSensorsOK,false);
});
test('String false tidak dianggap status pompa mati yang valid',()=>assert.equal(validateFrame({...valid(),pump:'false'},now).pumpValid,false));
test('Stop operator hanya valid bila boolean dan segar',()=>{
 const active=validateFrame({...valid(),operator_stop:true},now);
 assert.equal(active.operatorStop,true);assert.equal(active.operatorStopValid,true);
 assert.equal(validateFrame({...valid(),operator_stop:'true'},now).operatorStop,null);
 assert.equal(validateFrame({...valid(),operator_stop:false},now).operatorStop,false);
 const stale={...valid(),operator_stop:true,timestamp:new Date(now-STALE_MS-1).toISOString()};
 assert.equal(validateFrame(stale,now).operatorStop,null);
});
test('Mode yang tidak dikenal ditolak',()=>assert.equal(validateFrame({...valid(),mode:'UNKNOWN'},now).modeValid,false));
test('Skenario sensor rusak memisahkan parameter valid dan invalid',()=>{
 const r=validateFrame(makeFrame('invalid',now,0),now);assert.equal(r.fields.wall_C.value,null);assert.equal(r.fields.humidity_pct.value,null);assert.equal(r.fields.air_C.valid,true);assert.equal(r.fields.level_pct.valid,true);
});
test('Siklus otomatis: 5 detik ON, 10 detik jeda',()=>{
 const c=new PumpController();assert.equal(c.update(true,75,35,0),true);assert.equal(c.update(true,75,35,4999),true);assert.equal(c.update(true,75,35,5000),false);assert.equal(c.update(true,75,35,14999),false);assert.equal(c.update(true,75,35,15000),true);
});
test('Histeresis suhu mencegah ON/OFF di dekat ambang',()=>{
 const c=new PumpController();assert.equal(c.update(true,75,29,0),false);assert.equal(c.update(true,75,30,1),true);assert.equal(c.update(true,75,29,2),true);assert.equal(c.update(true,75,28,3),false);
});
test('Air rendah berhenti; level 25 belum pulih, level 30 pulih',()=>{
 const c=new PumpController();assert.equal(c.update(true,75,35,0),true);assert.equal(c.update(true,20,35,1),false);assert.equal(c.update(true,25,35,2),false);assert.equal(c.update(true,30,35,3),true);
});
test('Mode manual tidak dapat melewati pengaman air rendah',()=>{
 const c=new PumpController();c.setMode('MANUAL');c.toggleManual();assert.equal(c.update(true,75,26,0),true);assert.equal(c.update(true,12,26,1),false);assert.equal(c.update(true,75,26,2),false);
});
test('Kegagalan sensor kritis menghentikan pompa',()=>{
 const c=new PumpController();c.update(true,75,35,0);assert.equal(c.update(false,null,null,1),false);
});
test('Fault aliran memblokir pompa di kedua mode',()=>{
 for(const mode of ['AUTO','MANUAL']){const c=new PumpController();c.setMode(mode);c.toggleManual();assert.equal(c.update(true,75,35,0,true),false);}
});
test('CSV mempertahankan 0 dan false, tidak menulis null/NaN',()=>{
 const out=csv([{timestamp:'2026-10-29T14:00:00Z',wall_C:0,air_C:null,humidity_pct:NaN,level_pct:0,mode:'AUTO',pump:false}]);assert.match(out,/,0,,,0,AUTO,false/);assert.doesNotMatch(out,/null|NaN/);
});
