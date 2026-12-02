export function bookingCaptchaConfig(env){
  const siteKey=String(env.TURNSTILE_SITE_KEY||'').trim();
  const secret=String(env.TURNSTILE_SECRET_KEY||'').trim();
  return {required:Boolean(siteKey||secret),configured:Boolean(siteKey&&secret),siteKey};
}
export function bookingPublicConfig(env){
  return Response.json({captcha:bookingCaptchaConfig(env)},{headers:{'Cache-Control':'no-store'}});
}
export async function verifyBookingCaptcha(request,env,token,verify=fetch){
  const cfg=bookingCaptchaConfig(env);
  if(!cfg.required)return true;
  if(!cfg.configured||typeof token!=='string'||!token||token.length>2048)return false;
  try{
    const response=await verify('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
      method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token}),
      redirect:'error',signal:AbortSignal.timeout(8000)
    });
    const data=await response.json();
    return response.ok&&data.success===true&&data.action==='booking'&&data.hostname===new URL(request.url).hostname;
  }catch{return false}
}

// Lightweight per-process/per-isolate rate limit; Turnstile enforces single-use tokens.
const bookingQuota=new Map();
export function allowBookingRequest(ip,now=Date.now()){
  if(!ip)return true;
  const key=String(ip),windowMs=10*60*1000;
  let entry=bookingQuota.get(key);
  if(!entry||entry.until<=now){
    if(bookingQuota.size>=10000){
      for(const [k,v] of bookingQuota)if(v.until<=now)bookingQuota.delete(k);
      if(bookingQuota.size>=10000)return false;
    }
    entry={until:now+windowMs,count:0};bookingQuota.set(key,entry);
  }
  if(entry.count>=8)return false;
  entry.count++;return true;
}
