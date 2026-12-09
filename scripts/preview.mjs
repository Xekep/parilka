import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {isIP} from 'node:net';
import {handleBooking} from '../server/booking.mjs';
import {sendViaSocks} from '../server/telegram-node.mjs';
import {bookingPublicConfig} from '../server/booking-protection.mjs';
import {createNodePricing} from '../server/pricing-node.mjs';
import {handleYandexTile,mapPublicConfig} from '../server/yandex-tiles.mjs';
if(existsSync('.env'))process.loadEnvFile('.env');
const templateDemo=process.argv.includes('--template');
const port=Number(process.env.PORT||(templateDemo?8789:8788));
const bindHost=process.env.HOST||'0.0.0.0';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const publicDir=resolve('public');
const pricingRepository=await createNodePricing();
const refreshPricing=()=>pricingRepository.get().catch(()=>console.warn('Pricing refresh failed'));
void refreshPricing();setInterval(refreshPricing,60000).unref();
const server=http.createServer(async(req,res)=>{
  try{
    const remote=req.socket.remoteAddress||'';
    const trustedProxy=process.env.TRUST_PROXY==='1'&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote);
    const proto=trustedProxy&&req.headers['x-forwarded-proto']==='https'?'https':'http';
    const forwarded=trustedProxy&&typeof req.headers['x-forwarded-for']==='string'?req.headers['x-forwarded-for'].trim():'';
    const clientIp=isIP(forwarded)?forwarded:remote;
    const origin=proto+'://'+req.headers.host, url=new URL(req.url,origin);
    let response;
    if(url.pathname==='/prices.json'&&['GET','HEAD'].includes(req.method)){
      response=Response.json(await pricingRepository.get(),{headers:{'Cache-Control':'no-store'}});
    }else if(url.pathname==='/config.json'&&['GET','HEAD'].includes(req.method)){
      const config=JSON.parse(await readFile('public/config.json','utf8'));
      response=Response.json(mapPublicConfig(config,process.env),{headers:{'Cache-Control':'no-store'}});
    }else if(url.pathname==='/api/yandex-tile'){
      response=await handleYandexTile(new Request(url,{method:req.method}),process.env);
    }else if(url.pathname==='/api/booking-config'&&req.method==='GET'){
      response=bookingPublicConfig(process.env);
    }else if(url.pathname==='/api/booking'){
      const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>20000){res.writeHead(413);res.end();return}chunks.push(chunk)}
      const request=new Request(url,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)});
      let recipients=[];
      try{recipients=JSON.parse(await readFile(process.env.TELEGRAM_RECIPIENTS_FILE||'server/telegram-recipients.json','utf8'))}catch(error){if(error.code!=='ENOENT')recipients=null}
      response=await handleBooking(request,process.env,await pricingRepository.get(),fetch,JSON.parse(await readFile('public/config.json','utf8')),sendViaSocks,{recipients,clientIp});
    }else{
      const path=resolve(publicDir,'.'+(['/','/template-demo.html'].includes(url.pathname)?'/index.html':decodeURIComponent(url.pathname)));
      if(!path.startsWith(publicDir+'\\')&&!path.startsWith(publicDir+'/')){res.writeHead(404);res.end();return}
      response=new Response(await readFile(path),{headers:{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':'no-store'}});
    }
    res.writeHead(response.status,Object.fromEntries(response.headers.entries()));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('Not found')}
});
server.listen(port,bindHost,()=>console.log('Сайт запущен: http://localhost:'+port));
