import {calculate,money} from '../public/pricing.mjs';
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function handleBooking(request,env,prices,send=fetch,siteConfig={}){
  if(request.method!=='POST')return json({error:'Используйте POST'},405);
  if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'Неверный формат'},415);
  const origin=request.headers.get('Origin');
  if(origin&&origin!==new URL(request.url).origin)return json({error:'Неверный источник запроса'},403);
  let body;
  try{
    const raw=await request.text();if(raw.length>16000)return json({error:'Заявка слишком большая'},413);
    body=JSON.parse(raw);
  }catch{return json({error:'Неверный формат заявки'},400)}
  if(!body||typeof body!=='object'||body.website||body.consent!=='yes')return json({error:'Некорректная заявка или не дано согласие'},400);
  let phone=String(body.phone||'').trim(), name=String(body.name||'').trim().slice(0,80), comment=String(body.comment||'').trim().slice(0,1000);
  if(!/^[+\d\s().-]{7,40}$/.test(phone)||phone.replace(/\D/g,'').length<7)return json({error:'Укажите корректный телефон'},400);
  let result;
  try{result=calculate(prices,body.booking||{});if(result.date<new Intl.DateTimeFormat('sv-SE',{timeZone:siteConfig.timeZone||'Asia/Yekaterinburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()))return json({error:'Выберите актуальную дату посещения'},400)}
  catch{return json({error:'Проверьте параметры визита'},400)}
  if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID)return json({error:'Отправка пока не подключена: ожидаем настройку Telegram-бота. Заявка не отправлена.'},503);
  const text=[siteConfig.name?'Новая заявка · '+siteConfig.name:'Новая заявка на баню','',name?'Имя: '+name:null,'Телефон: '+phone,'Дата: '+result.date,'Начало: '+result.start+' (местное время)','Гостей: '+result.guests,'Часов: '+result.hours,'Тариф: '+(result.seasonal?'Праздничный':'Обычный')+(result.weekend?' / выходной':' / будний'),'','Выбранные услуги:',...result.lines.map(row=>'• '+row.name+' — '+(row.price<0?'−':'')+money(Math.abs(row.price))),'','Итого: '+money(result.total),'Комментарий: '+(comment||'—')].filter(x=>x!==null).join('\n');
  try{
    const response=await send('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text})});
    const data=await response.json();
    if(!response.ok||!data.ok)return json({error:'Telegram не принял заявку. Попробуйте позже.'},502);
    return json({ok:true});
  }catch{return json({error:'Не удалось связаться с Telegram. Попробуйте позже.'},502)}
}
