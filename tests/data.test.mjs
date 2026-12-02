import test from 'node:test';
import assert from 'node:assert/strict';
import { recordsFromFrame, mergeRecords, groupRecords, recordsCSV } from '../public/data.mjs';
import { makeFrame } from '../public/model.mjs';
const now=Date.parse('2026-11-21T10:00:00Z');
test('Live samples keep each telemetry key timestamp',()=>{
 const f={...makeFrame('normal',now,0),fieldTimestamps:{wall_C:now-10000,air_C:now,humidity_pct:now,level_pct:now,pump:now,mode:now,flow_fault:now}};
 const data=recordsFromFrame(f);assert.equal(data.find(r=>r.field==='wall_C').ts,now-10000);assert.equal(data.length,7);
});
test('History merge deduplicates and removes samples outside the selected window',()=>{
 const rows=[{field:'wall_C',ts:now,value:35},{field:'wall_C',ts:now-9999,value:20}];
 const data=mergeRecords(rows,[{field:'wall_C',ts:now,value:36},{field:'unknown',ts:now,value:1}],now-1000,now);
 assert.equal(data.length,1);assert.equal(data[0].value,36);assert.equal(data[0].valid,true);
});
test('Asynchronous key updates remain partial instead of inventing a combined measurement',()=>{
 const groups=groupRecords([{field:'wall_C',ts:now,value:35,valid:true},{field:'air_C',ts:now+100,value:29,valid:true}]);
 assert.equal(groups.length,2);assert.ok(groups.every(g=>g.status==='partial'));
});
test('History distinguishes valid, invalid and incomplete readings',()=>{
 const valid=recordsFromFrame(makeFrame('normal',now,0));assert.equal(groupRecords(valid)[0].status,'valid');
 const bad=valid.map(r=>r.field==='wall_C'?{...r,value:null,valid:false}:r);assert.equal(groupRecords(bad)[0].status,'invalid');
});
test('CSV retains zero and false, labels source, quotes fields, omits unsafe invalid input',()=>{
 const rows=[{ts:now,field:'level_pct',value:0,valid:true},{ts:now,field:'pump',value:false,valid:true},{ts:now,field:'wall_C',value:'=1+2',valid:false}];
 const out=recordsCSV(rows,'demo');assert.match(out,/"level_pct","0"/);assert.match(out,/"pump","false"/);assert.match(out,/"demo"/);assert.ok(!out.includes('=1+2'));assert.match(out,/2026-11-21T10:00:00.000Z/);
});
