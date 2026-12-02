import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApi, runtimeConfig, createSession, authenticated, historyRecords, HISTORY_LIMIT } from '../server/core.mjs';
import { DEFAULT_KEYS } from '../public/thingsboard.mjs';
const env={THINGSBOARD_URL:'https://thingsboard.example',THINGSBOARD_DEVICE_ID:'12345678-1234-1234-1234-123456789abc',THINGSBOARD_API_KEY:'server-secret-never-public',DASHBOARD_PASSWORD:'operator-password-test',SESSION_SECRET:'test-signing-secret-at-least-32-characters',DEVICE_NAME:'CC Test'};
const now=Date.parse('2026-11-21T10:00:00Z');
const request=(path,options={})=>new Request('https://dashboard.example'+path,options);
const cookie=async()=> 'cc_session='+await createSession(env,now);
const fixture=()=>Object.fromEntries(Object.entries({wall_C:'35',air_C:'29',humidity_pct:'65',level_pct:'74',pump:'true',mode:'AUTO',flow_fault:'false'}).map(([key,value])=>[key,[{ts:now,value}]]));
test('Status exposes setup state without exposing credentials',async()=>{
 const r=await handleApi(request('/api/status'),env,{now});const text=await r.text();const data=JSON.parse(text);
 assert.equal(data.configured,true);assert.equal(data.authenticated,false);assert.equal(data.deviceName,'CC Test');
 assert.equal(data.readOnly,false);assert.equal(data.control,true);
 for(const key of ['server-secret-never-public','operator-password-test',env.SESSION_SECRET,env.THINGSBOARD_DEVICE_ID])assert.ok(!text.includes(key));
 assert.equal(r.headers.get('cache-control'),'no-store');
});
test('Unconfigured backend fails closed for device data',async()=>{
 const r=await handleApi(request('/api/latest'),{},{now});assert.equal(r.status,503);assert.equal((await r.json()).error.code,'SETUP_REQUIRED');
});
test('Invalid server URL and key mapping are rejected',()=>{
 for(const e of [{THINGSBOARD_URL:'http://localhost'},{THINGSBOARD_KEY_MAP:'[]'},{THINGSBOARD_KEY_MAP:'{"constructor":"bad"}'},{THINGSBOARD_KEY_MAP:'{"air_C":"wall_C"}'}])assert.equal(runtimeConfig({...env,...e}).configured,false);
});
test('Device endpoints require an authenticated operator session',async()=>{
 for(const path of ['/api/latest','/api/history']){const r=await handleApi(request(path),env,{now});assert.equal(r.status,401);}
});
test('Login sets a secure HttpOnly signed session cookie',async()=>{
 const r=await handleApi(request('/api/login',{method:'POST',headers:{'content-type':'application/json','origin':'https://dashboard.example'},body:JSON.stringify({password:env.DASHBOARD_PASSWORD})}),env,{now});
 assert.equal(r.status,200);const set=r.headers.get('set-cookie');
 for(const flag of ['HttpOnly','SameSite=Strict','Secure','Max-Age=28800'])assert.ok(set.includes(flag));
 assert.equal(await authenticated(request('/api/latest',{headers:{cookie:set.split(';')[0]}}),env,now),true);
});
test('Wrong password, invalid JSON and non-JSON login are rejected',async()=>{
 for(const [body,type,status] of [['{"password":"wrong"}','application/json',401],['{','application/json',400],['x','text/plain',400]]){
 const r=await handleApi(request('/api/login',{method:'POST',headers:{'content-type':type,'x-real-ip':'login-errors'},body}),env,{now});assert.equal(r.status,status);
 }
});
test('Login rejects cross-origin requests',async()=>{
 const r=await handleApi(request('/api/login',{method:'POST',headers:{'content-type':'application/json',origin:'https://other.example'},body:JSON.stringify({password:env.DASHBOARD_PASSWORD})}),env,{now});assert.equal(r.status,403);
});
test('Session tampering, expiration and changed password invalidate access',async()=>{
 const value=await createSession(env,now);
 assert.equal(await authenticated(request('/api/latest',{headers:{cookie:'cc_session='+value+'x'}}),env,now),false);
 assert.equal(await authenticated(request('/api/latest',{headers:{cookie:'cc_session='+value}}),env,now+8*3600000+1000),false);
 assert.equal(await authenticated(request('/api/latest',{headers:{cookie:'cc_session='+value}}),{...env,DASHBOARD_PASSWORD:'changed-password-value'},now),false);
});
test('Logout expires the cookie and rejects cross-origin submission',async()=>{
 const r=await handleApi(request('/api/logout',{method:'POST',headers:{origin:'https://dashboard.example'}}),env,{now});
 assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
 const rejected=await handleApi(request('/api/logout',{method:'POST',headers:{origin:'https://other.example'}}),env,{now});assert.equal(rejected.status,403);
});
test('Latest route uses only server-configured ThingsBoard destination and authorization',async()=>{
 let captured;
 const r=await handleApi(request('/api/latest?server=https://attacker.example',{headers:{cookie:await cookie()}}),env,{now,fetcher:async(url,opts)=>{captured={url:new URL(url),opts};return new Response(JSON.stringify(fixture()));}});
 assert.equal(r.status,200);const data=await r.json();assert.equal(data.frame.wall_C,35);assert.equal(data.frame.pump,true);
 assert.equal(captured.url.origin,'https://thingsboard.example');assert.equal(captured.opts.headers['X-Authorization'],'ApiKey '+env.THINGSBOARD_API_KEY);assert.equal(captured.opts.redirect,'error');
 assert.ok(!JSON.stringify(data).includes(env.THINGSBOARD_API_KEY));
});
test('History uses requested allowed range, raw aggregation and bounded limit',async()=>{
 let queried;const r=await handleApi(request('/api/history?window=3600000',{headers:{cookie:await cookie()}}),env,{now,fetcher:async url=>{queried=new URL(url);return new Response(JSON.stringify(fixture()));}});
 const data=await r.json();assert.equal(r.status,200);assert.equal(data.records.length,7);assert.equal(queried.searchParams.get('startTs'),String(now-3600000));assert.equal(queried.searchParams.get('agg'),'NONE');assert.equal(queried.searchParams.get('limit'),String(HISTORY_LIMIT));
});
test('History rejects arbitrary ranges before contacting ThingsBoard',async()=>{
 const r=await handleApi(request('/api/history?window=999',{headers:{cookie:await cookie()}}),env,{now,fetcher:async()=>{throw new Error('Should not fetch');}});assert.equal(r.status,400);
});
for(const status of [401,403,404,429,500])test('Upstream '+status+' is translated without leaking response bodies',async()=>{
 const r=await handleApi(request('/api/latest',{headers:{cookie:await cookie()}}),env,{now,fetcher:async()=>new Response('sensitive upstream body',{status})});
 const text=await r.text();assert.ok(r.status>=500);assert.ok(!text.includes('sensitive'));assert.ok(!text.includes(env.THINGSBOARD_API_KEY));
});
test('Network errors and malformed response produce safe backend errors',async()=>{
 for(const fetcher of [async()=>{throw new Error(env.THINGSBOARD_API_KEY);},async()=>new Response('<html>'),async()=>new Response('[]')]){
 const r=await handleApi(request('/api/latest',{headers:{cookie:await cookie()}}),env,{now,fetcher});assert.equal(r.status,502);assert.ok(!(await r.text()).includes(env.THINGSBOARD_API_KEY));
 }
});
test('Unsupported endpoints and methods are rejected',async()=>{
 const missing=await handleApi(request('/api/other'),env,{now});assert.equal(missing.status,404);
 const method=await handleApi(request('/api/latest',{method:'POST'}),env,{now});assert.equal(method.status,405);assert.equal(method.headers.get('allow'),'GET');
});
const pumpRequest=(body='{"enabled":false}',headers={})=>request('/api/pump',{method:'POST',headers:{'content-type':'application/json','origin':'https://dashboard.example',...headers},body});
test('Pump command requires a session, same origin and boolean JSON',async()=>{
 const unauthenticated=await handleApi(pumpRequest(),env,{now,fetcher:async()=>{throw new Error('Should not fetch');}});
 assert.equal(unauthenticated.status,401);
 const crossOrigin=await handleApi(pumpRequest(undefined,{cookie:await cookie(),origin:'https://other.example'}),env,{now,fetcher:async()=>{throw new Error('Should not fetch');}});
 assert.equal(crossOrigin.status,403);
 const invalid=await handleApi(pumpRequest('{"enabled":"false"}',{cookie:await cookie()}),env,{now,fetcher:async()=>{throw new Error('Should not fetch');}});
 assert.equal(invalid.status,400);assert.equal((await invalid.json()).error.code,'INVALID_COMMAND');
 const nonJson=await handleApi(request('/api/pump',{method:'POST',headers:{cookie:await cookie(),'content-type':'text/plain'},body:'{}'}),env,{now,fetcher:async()=>{throw new Error('Should not fetch');}});
 assert.equal(nonJson.status,400);
 const wrongMethod=await handleApi(request('/api/pump',{headers:{cookie:await cookie()}}),env,{now});assert.equal(wrongMethod.status,405);assert.equal(wrongMethod.headers.get('allow'),'POST');
});
test('Pump command sends one-way RPC to the configured device only',async()=>{
 let captured;
 const r=await handleApi(pumpRequest('{"enabled":false}',{cookie:await cookie()}),env,{now,fetcher:async(url,opts)=>{captured={url:new URL(url),opts};return new Response('',{status:200});}});
 const text=await r.text();
 assert.equal(r.status,200);assert.deepEqual(JSON.parse(text),{ok:true,enabled:false});
 assert.equal(captured.url.origin,'https://thingsboard.example');
 assert.equal(captured.url.pathname,'/api/rpc/oneway/'+env.THINGSBOARD_DEVICE_ID);
 assert.equal(captured.opts.method,'POST');assert.equal(captured.opts.redirect,'error');
 assert.equal(captured.opts.headers['X-Authorization'],'ApiKey '+env.THINGSBOARD_API_KEY);
 assert.deepEqual(JSON.parse(captured.opts.body),{method:'setPumpEnabled',params:{enabled:false},timeout:5000});
 assert.ok(!text.includes(env.THINGSBOARD_API_KEY));
});
for(const [status,code] of [[401,'THINGSBOARD_RPC_AUTH'],[403,'THINGSBOARD_RPC_AUTH'],[404,'DEVICE_NOT_FOUND'],[429,'THINGSBOARD_LIMIT'],[504,'DEVICE_OFFLINE'],[500,'THINGSBOARD_ERROR']])test('Pump upstream '+status+' is translated safely',async()=>{
 const r=await handleApi(pumpRequest(undefined,{cookie:await cookie()}),env,{now,fetcher:async()=>new Response('sensitive upstream body',{status})});
 const text=await r.text();assert.equal((JSON.parse(text).error).code,code);assert.ok(r.status>=502);assert.ok(!text.includes('sensitive'));assert.ok(!text.includes(env.THINGSBOARD_API_KEY));
});
test('Pump network failure is reported without leaking credentials',async()=>{
 const r=await handleApi(pumpRequest(undefined,{cookie:await cookie()}),env,{now,fetcher:async()=>{throw new Error(env.THINGSBOARD_API_KEY);}});
 const text=await r.text();assert.equal(r.status,502);assert.equal(JSON.parse(text).error.code,'THINGSBOARD_UNREACHABLE');assert.ok(!text.includes(env.THINGSBOARD_API_KEY));
});
test('History values are normalized, deduplicated and constrained to time range',()=>{
 const payload={wall_C:[{ts:now,value:'35'},{ts:now,value:'99'},{ts:now-99999,value:'20'},{ts:now+6000,value:'22'}],pump:[{ts:now,value:'false'}],humidity_pct:[{ts:now,value:'invalid'}]};
 const {records}=historyRecords(payload,DEFAULT_KEYS,now-10000,now);
 assert.equal(records.length,3);assert.equal(records.find(p=>p.field==='wall_C').value,35);assert.equal(records.find(p=>p.field==='pump').value,false);assert.equal(records.find(p=>p.field==='humidity_pct').valid,false);
});
test('Repeated invalid login attempts are temporarily limited',async()=>{
 let r;for(let i=0;i<9;i++)r=await handleApi(request('/api/login',{method:'POST',headers:{'content-type':'application/json','x-real-ip':'rate-limit-test'},body:'{"password":"bad"}'}),env,{now});
 assert.equal(r.status,429);assert.equal(r.headers.get('retry-after'),'60');
});
