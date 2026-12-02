// Telegram Bot API transport shared by the Node server and the hosted Worker.
// The Worker route and headers are compatible with tracker.terraria-z.ru.
export async function sendTelegramMessage(env,payload,send=fetch,socksSend,method='sendMessage'){
  if(!['sendMessage','sendRichMessage'].includes(method))throw Error('Unknown Telegram method');
  const mode=String(env.TELEGRAM_PROXY_MODE||'direct').trim().toLowerCase();
  const token=String(env.TELEGRAM_BOT_TOKEN||'');
  const options={
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(15000)
  };
  const directUrl='https://api.telegram.org/bot'+token+'/'+method;
  if(mode==='direct')return send(directUrl,options);
  if(mode==='cloudflare'||mode==='worker'){
    const raw=String(env.TELEGRAM_WORKER_URL||'').trim();
    const secret=String(env.TELEGRAM_WORKER_SECRET||'');
    let origin;
    try{
      const url=new URL(raw);
      if(url.protocol!=='https:'||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(url.hostname))throw Error();
      origin=url.origin;
    }catch{throw Error('Некорректный HTTPS-адрес Telegram Worker.')}
    if(!/^[A-Za-z0-9_-]{32,128}$/.test(secret)||!/^[0-9]+:[A-Za-z0-9_-]+$/.test(token))throw Error('Telegram Worker не настроен.');
    options.headers['X-Tracker-Relay-Key']=secret;
    options.headers['X-Tracker-Bot-Token']=token;
    return send(origin+'/bot/'+method,options);
  }
  if(mode==='socks5'){
    if(typeof socksSend!=='function')throw Error('SOCKS5 недоступен в этом окружении; используйте cloudflare.');
    const host=String(env.TELEGRAM_PROXY_HOST||'').trim();
    const port=Number(env.TELEGRAM_PROXY_PORT||0);
    if(!host||!Number.isInteger(port)||port<1||port>65535)throw Error('SOCKS5-прокси Telegram не настроен.');
    if(!/^(?:[a-zA-Z0-9.-]+|\[[0-9a-fA-F:]+\]|[0-9a-fA-F:]+)$/.test(host))throw Error('Некорректный адрес SOCKS5.');
    const hostname=host.includes(':')&&!host.startsWith('[')?'['+host+']':host;
    const proxy=new URL('socks5h://'+hostname+':'+port);
    proxy.username=String(env.TELEGRAM_PROXY_USERNAME||'');
    proxy.password=String(env.TELEGRAM_PROXY_PASSWORD||'');
    return socksSend(directUrl,options,proxy);
  }
  throw Error('Неизвестный режим подключения Telegram.');
}
