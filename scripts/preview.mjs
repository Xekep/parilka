import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {handleBooking} from '../server/booking.mjs';
if(existsSync('.env'))process.loadEnvFile('.env');
const port=Number(process.env.PORT||8788);
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const publicDir=resolve('public');
const server=http.createServer(async(req,res)=>{
  try{
    const origin='http://'+req.headers.host, url=new URL(req.url,origin);
    let response;
    if(url.pathname==='/api/booking'){
      const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>20000){res.writeHead(413);res.end();return}chunks.push(chunk)}
      const request=new Request(url,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)});
      response=await handleBooking(request,process.env,JSON.parse(await readFile('public/prices.json','utf8')),fetch,JSON.parse(await readFile('public/config.json','utf8')));
    }else{
      const path=resolve(publicDir,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
      if(!path.startsWith(publicDir+'\\')&&!path.startsWith(publicDir+'/')){res.writeHead(404);res.end();return}
      response=new Response(await readFile(path),{headers:{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':'no-store'}});
    }
    res.writeHead(response.status,Object.fromEntries(response.headers.entries()));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('Not found')}
});
server.listen(port,'0.0.0.0',()=>console.log('Сайт запущен: http://localhost:'+port));
