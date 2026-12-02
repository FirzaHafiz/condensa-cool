import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/index.mjs';
function response(){
 const result={statusCode:200,headers:{},body:''};
 result.setHeader=(k,v)=>result.headers[k]=v;
 result.end=text=>result.body=text||'';
 return result;
}
test('Vercel rewrite adapter dispatches /api/status with original query route',async()=>{
 const res=response();await handler({url:'/api/index?route=status',method:'GET',headers:{host:'condensa.example'}},res);
 assert.equal(res.statusCode,200);assert.equal(typeof JSON.parse(res.body).configured,'boolean');assert.equal(res.headers['cache-control'],'no-store');
});
test('Vercel rewrite adapter preserves method restrictions',async()=>{
 const res=response();await handler({url:'/api/index?route=latest',method:'POST',headers:{host:'condensa.example'},body:{}},res);
 assert.equal(res.statusCode,405);assert.equal(res.headers.allow,'GET');
});
test('Vercel adapter rejects unknown rewritten routes',async()=>{
 const res=response();await handler({url:'/api/index?route=not-a-route',method:'GET',headers:{host:'condensa.example'}},res);assert.equal(res.statusCode,404);
});
test('Vercel helper query fallback dispatches a rewritten request',async()=>{
 const res=response();await handler({url:'/api/index',query:{route:'status'},method:'GET',headers:{host:'condensa.example'}},res);
 assert.equal(res.statusCode,200);assert.equal(typeof JSON.parse(res.body).configured,'boolean');
});
