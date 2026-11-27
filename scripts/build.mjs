import {readFile,writeFile,mkdir,readdir,rm} from 'node:fs/promises';
import {extname,join} from 'node:path';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const assets={};
async function walk(dir,prefix=''){
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const relative=prefix+'/'+entry.name, path=join(dir,entry.name);
    if(entry.isDirectory())await walk(path,relative);
    else assets[relative]=[types[extname(path)]||'application/octet-stream',(await readFile(path)).toString('base64')];
  }
}
await walk('public');
const pricing=(await readFile('public/pricing.mjs','utf8')).replaceAll('export ','');
const booking=(await readFile('server/booking.mjs','utf8')).replace(/^import .*\r?\n/m,'').replaceAll('export ','');
const manifest=JSON.parse(await readFile('.openai/hosting.json','utf8'));
delete manifest.static;
await writeFile('.openai/hosting.json',JSON.stringify(manifest,null,2)+'\n');
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/.openai/hosting.json',JSON.stringify(manifest,null,2));
const source=pricing+'\n'+booking+'\nconst assets='+JSON.stringify(assets)+';\nconst prices='+await readFile('public/prices.json','utf8')+';\nconst siteConfig='+await readFile('public/config.json','utf8')+';\n'+
`export default {async fetch(request,env){const url=new URL(request.url);if(url.pathname==='/api/booking')return handleBooking(request,env,prices,fetch,siteConfig);if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});const asset=assets[url.pathname==='/'?'/index.html':url.pathname];if(!asset)return new Response('Not found',{status:404});const body=Uint8Array.from(atob(asset[1]),c=>c.charCodeAt(0));return new Response(request.method==='HEAD'?null:body,{headers:{'Content-Type':asset[0],'Cache-Control':url.pathname.startsWith('/images/')?'public, max-age=86400':'no-cache','X-Content-Type-Options':'nosniff'}})}};`;
await writeFile('dist/server/index.js',source);
console.log('Worker assembled; '+Object.keys(assets).length+' assets; '+Buffer.byteLength(source)+' bytes');
