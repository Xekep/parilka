const tilesOrigin='https://tiles.api-maps.yandex.ru';

async function hmac(secret,value){
  const key=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value)));
}

export async function signedYandexTileUrl({apiKey,secret,x,y,z,mode='ttl',now=new Date()}){
  const path='/v1/tiles/?apikey='+encodeURIComponent(apiKey)+'&lang=ru_RU&x='+x+'&y='+y+'&z='+z+'&l=map&projection=web_mercator&maptype=map';
  const bytes=Uint8Array.from(atob(secret.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  if(bytes.length!==16)throw Error('Invalid Yandex signing secret');
  const signingKey=mode==='plain'?bytes:await hmac(bytes,now.toISOString().slice(0,13)+':00:00Z');
  const signature=btoa(String.fromCharCode(...await hmac(signingKey,path))).replaceAll('+','-').replaceAll('/','_');
  return tilesOrigin+path+'&signature='+encodeURIComponent(signature);
}

export async function handleYandexTile(request,env,send=fetch){
  if(request.method!=='GET')return new Response(null,{status:405});
  if(!env.YANDEX_TILES_API_KEY||!env.YANDEX_TILES_SIGNING_SECRET)return new Response(null,{status:503});
  const url=new URL(request.url);
  const values=['x','y','z'].map(name=>url.searchParams.get(name));
  if(values.some(value=>value===null||!/^\d{1,8}$/.test(value)))return new Response(null,{status:400});
  const [x,y,z]=values.map(Number);
  if(z>19||x>=2**z||y>=2**z)return new Response(null,{status:400});
  try{
    const tileUrl=await signedYandexTileUrl({apiKey:env.YANDEX_TILES_API_KEY,secret:env.YANDEX_TILES_SIGNING_SECRET,x,y,z,mode:env.YANDEX_TILES_SIGNING_MODE});
    const response=await send(tileUrl,{headers:{Referer:url.origin+'/'},signal:AbortSignal.timeout(12000),redirect:'error'});
    if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))return new Response(null,{status:response.ok?502:response.status,headers:{'Cache-Control':'no-store'}});
    return new Response(response.body,{headers:{'Content-Type':response.headers.get('content-type'),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }catch{return new Response(null,{status:502,headers:{'Cache-Control':'no-store'}})}
}

export function mapPublicConfig(config,env){
  const signed=Boolean(env.YANDEX_TILES_API_KEY&&env.YANDEX_TILES_SIGNING_SECRET);
  return {...config,map:{...config.map,yandexTilesSigned:signed,yandexTilesApiKey:signed?'':env.YANDEX_TILES_API_KEY||''}};
}
