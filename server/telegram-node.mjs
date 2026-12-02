import https from 'node:https';
import {SocksProxyAgent} from 'socks-proxy-agent';

// socks5h delegates Telegram DNS resolution to the SOCKS5 server, matching
// CURLPROXY_SOCKS5_HOSTNAME in the tracker. TLS verification remains enabled.
export async function sendViaSocks(url,options,proxy){
  const agent=new SocksProxyAgent(proxy,{timeout:12000});
  try{
    return await new Promise((resolve,reject)=>{
      const body=Buffer.from(options.body||'');
      const req=https.request(url,{
        method:options.method,
        headers:{...options.headers,'Content-Length':body.length},
        signal:options.signal,agent
      },res=>{
        const chunks=[];let bytes=0;
        res.on('data',chunk=>{
          bytes+=chunk.length;
          if(bytes>65536){res.destroy(new Error('Telegram response too large'));return}
          chunks.push(chunk);
        });
        res.on('error',reject);
        res.on('aborted',()=>reject(Error('Telegram response interrupted')));
        res.on('end',()=>{
          try{resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:{'Content-Type':'application/json'}}))}
          catch(error){reject(error)}
        });
      });
      req.on('error',reject);
      req.end(body);
    });
  }finally{agent.destroy()}
}
