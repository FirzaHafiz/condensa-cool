import { cp, rm } from 'node:fs/promises';
await rm('vercel-public',{recursive:true,force:true});
await cp('public','vercel-public',{recursive:true});
console.log('Vercel assets prepared. API handled by api/index.mjs.');
