// Compatible with the tracker's Bot API relay. No arbitrary upstream URLs.
const keyPattern=/^[A-Za-z0-9_-]{32,128}$/;
const encoder=new TextEncoder();
const fail=(status,description)=>Response.json({ok:false,description},{status,headers:{'Cache-Control':'no-store'}});
async function authorized(request,secret){
  const candidate=request.headers.get('X-Tracker-Relay-Key')||'';
  if(!keyPattern.test(secret||'')||!keyPattern.test(candidate))return false;
  const hashes=await Promise.all([candidate,secret].map(value=>crypto.subtle.digest('SHA-256',encoder.encode(value))));
  const a=new Uint8Array(hashes[0]),b=new Uint8Array(hashes[1]);
  let difference=0;
  for(let i=0;i<a.length;i++)difference|=a[i]^b[i];
  return difference===0;
}
export async function handleTelegramRelay(request,env,send=fetch){
  if(!await authorized(request,env.RELAY_KEY))return fail(403,'Access denied');
  const url=new URL(request.url);
  // Only methods needed for this site and connection diagnostics.
  const method=url.pathname==='/bot/sendMessage'&&request.method==='POST'?'sendMessage':
    url.pathname==='/bot/sendRichMessage'&&request.method==='POST'?'sendRichMessage':
    url.pathname==='/bot/getMe'&&['GET','POST'].includes(request.method)?'getMe':null;
  if(!method)return fail(404,'Unknown Telegram route');
  const token=request.headers.get('X-Tracker-Bot-Token')||'';
  if(!/^[0-9]+:[A-Za-z0-9_-]+$/.test(token))return fail(400,'Invalid bot token');
  try{
    const body=request.method==='POST'?await request.text():undefined;
    if(body?.length>65536)return fail(413,'Request too large');
    const headers=new Headers({'Accept':'application/json'});
    if(body!==undefined)headers.set('Content-Type',request.headers.get('Content-Type')||'application/json');
    const response=await send('https://api.telegram.org/bot'+token+'/'+method,{
      method:request.method,headers,body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)
    });
    const outgoing=new Headers({'Cache-Control':'no-store','Content-Type':response.headers.get('Content-Type')||'application/json'});
    const retry=response.headers.get('Retry-After');if(retry)outgoing.set('Retry-After',retry);
    return new Response(response.body,{status:response.status,headers:outgoing});
  }catch{return fail(502,'Telegram upstream unavailable')}
}
export default {fetch(request,env){return handleTelegramRelay(request,env)}};
