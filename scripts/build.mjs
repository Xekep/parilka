import {readFile,writeFile,mkdir,readdir,rm} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {priceTableRows} from '../server/pricing-table.mjs';
import {priceListFromRows} from '../server/pricing-source.mjs';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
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
const pricingTable=(await readFile('server/pricing-table.mjs','utf8')).replaceAll('export ','');
const pricingSource=(await readFile('server/pricing-source.mjs','utf8')).replace(/^import .*\r?\n/gm,'').replaceAll('export ','');
const telegram=(await readFile('server/telegram.mjs','utf8')).replaceAll('export ','');
const message=(await readFile('server/booking-message.mjs','utf8')).replace(/^import .*\r?\n/gm,'').replaceAll('export ','');
const protection=(await readFile('server/booking-protection.mjs','utf8')).replaceAll('export ','');
const booking=(await readFile('server/booking.mjs','utf8')).replace(/^import .*\r?\n/gm,'').replaceAll('export ','');
const yandexTiles=(await readFile('server/yandex-tiles.mjs','utf8')).replaceAll('export ','');
let recipients=[];
try{recipients=JSON.parse(await readFile('server/telegram-recipients.json','utf8'))}catch(error){if(error.code!=='ENOENT')throw error}
const fallbackPrices=JSON.parse(await readFile('public/prices.json','utf8'));
const config=JSON.parse(await readFile('public/config.json','utf8'));
const sheetRows=await priceTableRows(await readFile('price-list.xlsx'));
priceListFromRows(sheetRows,fallbackPrices,new Date().toISOString().slice(0,10));
const priceSourceConfig=JSON.parse(await readFile('pricing-source.json','utf8'));
const manifest=JSON.parse(await readFile('.openai/hosting.json','utf8'));
delete manifest.static;
await writeFile('.openai/hosting.json',JSON.stringify(manifest,null,2)+'\n');
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/.openai/hosting.json',JSON.stringify(manifest,null,2));
const source=pricing+'\n'+pricingTable+'\n'+pricingSource+'\n'+telegram+'\n'+message+'\n'+protection+'\n'+booking+'\n'+yandexTiles+'\nconst recipients='+JSON.stringify(recipients)+';\nconst assets='+JSON.stringify(assets)+';\nconst fallbackPrices='+JSON.stringify(fallbackPrices)+';\nconst siteConfig='+JSON.stringify(config)+';\nconst sheetRows='+JSON.stringify(sheetRows)+';\nconst priceSourceConfig='+JSON.stringify(priceSourceConfig)+';\n'+
`const pricingRepository=createPricingRepository({fallback:fallbackPrices,loadLocal:async()=>sheetRows,loadSettings:async()=>priceSourceConfig,timeZone:siteConfig.timeZone});export default {async fetch(request,env){const url=new URL(request.url);if(url.pathname==='/prices.json'&&['GET','HEAD'].includes(request.method)){const p=await pricingRepository.get();return new Response(request.method==='HEAD'?null:JSON.stringify(p),{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}})}if(url.pathname==='/config.json'&&['GET','HEAD'].includes(request.method))return new Response(request.method==='HEAD'?null:JSON.stringify(mapPublicConfig(siteConfig,env)),{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});if(url.pathname==='/api/yandex-tile')return handleYandexTile(request,env);if(url.pathname==='/api/booking-config'&&request.method==='GET')return bookingPublicConfig(env);if(url.pathname==='/api/booking')return handleBooking(request,env,await pricingRepository.get(),fetch,siteConfig,undefined,{recipients,clientIp:request.headers.get('CF-Connecting-IP')});if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});const asset=assets[['/','/template-demo.html'].includes(url.pathname)?'/index.html':url.pathname];if(!asset)return new Response('Not found',{status:404});const body=Uint8Array.from(atob(asset[1]),c=>c.charCodeAt(0));return new Response(request.method==='HEAD'?null:body,{headers:{'Content-Type':asset[0],'Cache-Control':url.pathname.startsWith('/images/')?'public, max-age=86400':'no-cache','X-Content-Type-Options':'nosniff'}})}};`;
await writeFile('dist/server/index.js',source);
console.log('Worker assembled; '+Object.keys(assets).length+' assets; '+Buffer.byteLength(source)+' bytes');
