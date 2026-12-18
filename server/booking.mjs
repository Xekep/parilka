import {calculate,MAX_GUESTS,bookingLeadMinutes,bookingSubmissionStatus} from '../public/pricing.mjs';
import {sendTelegramMessage} from './telegram.mjs';
import {telegramRecipients,createBookingMessages} from './booking-message.mjs';
import {allowBookingRequest,verifyBookingCaptcha} from './booking-protection.mjs';
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function handleBooking(request,env,prices,send=fetch,siteConfig={},socksSend,context={}){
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
  const now=context.now??new Date();
  const submission=bookingSubmissionStatus(siteConfig,now);
  if(!submission.open)return json({error:submission.message},403);
  if(prices.version&&body.priceVersion&&body.priceVersion!==prices.version)return json({error:'Прайс обновился. Обновите страницу, чтобы увидеть актуальную стоимость.'},409);
  let phone=String(body.phone||'').trim(), name=String(body.name||'').trim().slice(0,80), comment=String(body.comment||'').trim().slice(0,1000);
  if(!/^[+\d\s().-]{7,40}$/.test(phone)||phone.replace(/\D/g,'').length<7)return json({error:'Укажите корректный телефон'},400);
  const guests=Number(body.booking?.guests);
  if(!Number.isInteger(guests)||guests<1||guests>MAX_GUESTS)return json({error:'Количество гостей — от 1 до '+MAX_GUESTS+'.'},400);
  let result;
  try{result=calculate(prices,{...body.booking,discount:'none'});if(!(bookingLeadMinutes(result.date,result.start,now,siteConfig.timeZone||'Asia/Yekaterinburg')>0))return json({error:'Выбранное время уже прошло по Екатеринбургу. Укажите будущее время посещения.'},400)}
  catch{return json({error:'Проверьте параметры визита'},400)}
  let recipients;
  try{recipients=telegramRecipients(env,context.recipients)}catch{return json({error:'Список получателей Telegram пока не настроен.'},503)}
  if(!env.TELEGRAM_BOT_TOKEN||!recipients.length)return json({error:'Отправка пока не подключена: ожидаем настройку Telegram-бота. Заявка не отправлена.'},503);
  if(!allowBookingRequest(context.clientIp))return json({error:'Слишком много заявок. Попробуйте немного позже.'},429);
  if(!await verifyBookingCaptcha(request,env,body.captchaToken,context.verifyCaptcha))return json({error:'Не удалось подтвердить проверку. Попробуйте ещё раз.'},403);
  const messages=createBookingMessages({result,siteConfig,phone,name,comment});
  const deliveries=await Promise.allSettled(recipients.map(async chat_id=>{
    let response=await sendTelegramMessage(env,{chat_id,...messages.rich},send,socksSend,'sendRichMessage');
    let data=await response.json();
    // A definite unsupported-method response cannot have delivered the message.
    if(response.status===404&&!data.ok){
      response=await sendTelegramMessage(env,{chat_id,...messages.plain},send,socksSend);
      data=await response.json();
    }
    return response.ok&&data.ok===true;
  }));
  const delivered=deliveries.filter(value=>value.status==='fulfilled'&&value.value).length;
  if(delivered!==recipients.length)console.warn('Booking notification delivery:',delivered,'of',recipients.length);
  // Do not tell clients to retry a partially delivered request (duplicate notices).
  if(delivered>0)return json({ok:true});
  return json({error:'Telegram не принял заявку. Попробуйте позже.'},502);
}
