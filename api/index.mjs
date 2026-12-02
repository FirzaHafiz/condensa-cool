import { handleApi } from '../server/core.mjs';
// Node.js adapter for Vercel. No ThingsBoard credentials reach the browser.
export default async function handler(req,res){
  const headers=new Headers();
  for(const [key,value] of Object.entries(req.headers||{}))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(','):String(value));
  const parsed=new URL(req.url,'https://'+(req.headers.host||'localhost'));
  const route=parsed.searchParams.get('route')||(typeof req.query?.route==='string'?req.query.route:null);
  if(!parsed.searchParams.has('window')&&typeof req.query?.window==='string')parsed.searchParams.set('window',req.query.window);
  if(route){parsed.pathname='/api/'+route;parsed.searchParams.delete('route');}
  const url=parsed.toString();
  const method=req.method||'GET';
  const input={method,headers};
  if(method!=='GET'&&method!=='HEAD'){
    if(req.body!==undefined)input.body=typeof req.body==='string'?req.body:Buffer.isBuffer(req.body)?req.body.toString('utf8'):JSON.stringify(req.body);
    else {let body='';for await(const chunk of req){body+=chunk;if(body.length>2048){res.statusCode=413;res.end();return;}}input.body=body;}
  }
  const response=await handleApi(new Request(url,input),process.env);
  res.statusCode=response.status;
  for(const [key,value] of response.headers)res.setHeader(key,value);
  res.end(await response.text());
}
