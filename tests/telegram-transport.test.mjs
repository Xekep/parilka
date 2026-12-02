import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {sendTelegramMessage} from '../server/telegram.mjs';
import {sendViaSocks} from '../server/telegram-node.mjs';
import {handleTelegramRelay} from '../deploy/cloudflare/telegram-relay.mjs';
import {handleBooking} from '../server/booking.mjs';

const token='123456:synthetic_token';
const secret='test_relay_key_0123456789_abcdef';
const key=secret+'x'.repeat(Math.max(0,32-secret.length));
const payload={chat_id:'42',text:'Test'};
const env={TELEGRAM_BOT_TOKEN:token,TELEGRAM_RECIPIENTS_JSON:'["42"]'};
const worker={...env,TELEGRAM_PROXY_MODE:'cloudflare',TELEGRAM_WORKER_URL:'https://relay.example.org/',TELEGRAM_WORKER_SECRET:key};
const socks={...env,TELEGRAM_PROXY_MODE:'socks5',TELEGRAM_PROXY_HOST:'proxy.example.org',TELEGRAM_PROXY_PORT:'1080',TELEGRAM_PROXY_USERNAME:'test@user',TELEGRAM_PROXY_PASSWORD:'p:a/ss'};

test('direct mode posts to Telegram with redirects forbidden',async()=>{
  await sendTelegramMessage(env,payload,async(url,options)=>{
    assert.equal(url,'https://api.telegram.org/bot'+token+'/sendMessage');
    assert.equal(options.redirect,'error');
    assert.deepEqual(JSON.parse(options.body),payload);
    return Response.json({ok:true});
  });
});
test('Worker mode uses the tracker protocol and passes the token solely in the header',async()=>{
  await sendTelegramMessage(worker,payload,async(url,options)=>{
    assert.equal(url,'https://relay.example.org/bot/sendMessage');
    assert.equal(options.headers['X-Tracker-Relay-Key'],key);
    assert.equal(options.headers['X-Tracker-Bot-Token'],token);
    assert.equal(options.redirect,'error');
    assert.deepEqual(JSON.parse(options.body),payload);
    return Response.json({ok:true});
  });
});
test('SOCKS5 mode supplies a socks5h URI and safely encoded credentials',async()=>{
  await sendTelegramMessage(socks,payload,async()=>assert.fail('must not make a direct request'),async(url,options,proxy)=>{
    assert.equal(url,'https://api.telegram.org/bot'+token+'/sendMessage');
    assert.equal(proxy.protocol,'socks5h:');
    assert.equal(proxy.hostname,'proxy.example.org');
    assert.equal(proxy.port,'1080');
    assert.equal(decodeURIComponent(proxy.username),'test@user');
    assert.equal(decodeURIComponent(proxy.password),'p:a/ss');
    return Response.json({ok:true});
  });
});
test('invalid configuration fails closed, with no direct fallback',async()=>{
  const never=async()=>assert.fail('unexpected network call');
  for(const bad of [{...worker,TELEGRAM_WORKER_URL:'http://relay.example.org'}, {...worker,TELEGRAM_WORKER_URL:'https://relay.example.org/path'}, {...worker,TELEGRAM_WORKER_SECRET:'short'}, {...socks,TELEGRAM_PROXY_PORT:'0'}, {...env,TELEGRAM_PROXY_MODE:'unknown'}]){
    await assert.rejects(()=>sendTelegramMessage(bad,payload,never,never));
  }
  await assert.rejects(()=>sendTelegramMessage(socks,payload,never),/SOCKS5/);
});
test('authenticated relay accepts only Telegram Bot API routes and strips relay credentials',async()=>{
  const build=(path,suppliedKey=key)=>new Request('https://relay.example.org'+path,{
    method:'POST',headers:{'Content-Type':'application/json','X-Tracker-Relay-Key':suppliedKey,'X-Tracker-Bot-Token':token},body:JSON.stringify(payload)
  });
  const never=async()=>assert.fail('unexpected upstream call');
  assert.equal((await handleTelegramRelay(build('/bot/sendMessage','invalid'),{RELAY_KEY:key},never)).status,403);
  assert.equal((await handleTelegramRelay(build('/elsewhere'),{RELAY_KEY:key},never)).status,404);
  const result=await handleTelegramRelay(build('/bot/sendMessage'),{RELAY_KEY:key},async(url,options)=>{
    assert.equal(url,'https://api.telegram.org/bot'+token+'/sendMessage');
    assert.equal(options.headers.has('X-Tracker-Relay-Key'),false);
    assert.equal(options.headers.has('X-Tracker-Bot-Token'),false);
    assert.deepEqual(JSON.parse(options.body),payload);
    return Response.json({ok:true});
  });
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{ok:true});
});
test('local SOCKS5 handshake requests Telegram hostname resolution on the proxy',async()=>{
  // A mock SOCKS5 endpoint accepts only the handshake and denies the connection.
  // The test never contacts Telegram and uses a synthetic token.
  let requested;
  const server=net.createServer(socket=>{
    let state=0,buffer=Buffer.alloc(0);
    socket.on('data',chunk=>{
      buffer=Buffer.concat([buffer,chunk]);
      if(state===0&&buffer.length>=2&&buffer.length>=2+buffer[1]){
        buffer=buffer.subarray(2+buffer[1]);state=1;
        socket.write(Buffer.from([5,0]));
      }
      if(state===1&&buffer.length>=5&&buffer[3]===3&&buffer.length>=7+buffer[4]){
        const length=buffer[4];
        requested={host:buffer.subarray(5,5+length).toString(),port:buffer.readUInt16BE(5+length)};
        state=2;
        socket.end(Buffer.from([5,5,0,1,0,0,0,0,0,0]));
      }
    });
    socket.on('error',()=>{});
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    await assert.rejects(()=>sendTelegramMessage({...env,TELEGRAM_PROXY_MODE:'socks5',TELEGRAM_PROXY_HOST:'127.0.0.1',TELEGRAM_PROXY_PORT:String(server.address().port)},payload,async()=>assert.fail('direct connection'),sendViaSocks));
    assert.deepEqual(requested,{host:'api.telegram.org',port:443});
  }finally{await new Promise(resolve=>server.close(resolve))}
});
test('booking sends the recalculated message through Worker mode',async()=>{
  const prices=JSON.parse(readFileSync(new URL('../public/prices.json',import.meta.url),'utf8'));
  const request=new Request('http://localhost/api/booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    phone:'+79991234567',consent:'yes',booking:{date:'2099-12-01',start:'10:00',guests:4,hours:3,discount:'none',quantities:{tea:1}}
  })});
  const response=await handleBooking(request,worker,prices,async(url,options)=>{
    assert.equal(url,'https://relay.example.org/bot/sendRichMessage');
    assert.equal(options.headers['X-Tracker-Bot-Token'],token);
    const message=JSON.parse(options.body);
    assert.equal(message.chat_id,'42');
    assert.match(message.rich_message.markdown,/\+79991234567/);
    assert.match(message.rich_message.markdown,/Итого:/);
    return Response.json({ok:true});
  });
  assert.equal(response.status,200);
});
