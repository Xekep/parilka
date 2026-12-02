import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleBooking} from '../server/booking.mjs';
import {createBookingMessages,telegramRecipients} from '../server/booking-message.mjs';
import {bookingPublicConfig,allowBookingRequest} from '../server/booking-protection.mjs';
import {calculate} from '../public/pricing.mjs';
import {handleTelegramRelay} from '../deploy/cloudflare/telegram-relay.mjs';

const prices=JSON.parse(readFileSync(new URL('../public/prices.json',import.meta.url),'utf8'));
const booking={date:'2099-12-01',start:'10:00',guests:4,hours:3,discount:'none',quantities:{tea:2,heat:1}};
const phone='+7 (999) 123-45-67';
const request=(extra={})=>new Request('https://banya.example/api/booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone,name:'Анна',comment:'Чай & веник! [тест](https://example.org)',consent:'yes',booking,...extra})});
const env={TELEGRAM_BOT_TOKEN:'123456:test_token'};
const noSend=()=>assert.fail('Telegram must not be called');

test('every unique configured chat receives the native Markdown table and copy button, not the request-supplied ID',async()=>{
  const sent=[];
  const response=await handleBooking(request({chat_id:'999'}),env,prices,async(url,opts)=>{
    assert.match(url,/\/sendRichMessage$/);sent.push(JSON.parse(opts.body));return Response.json({ok:true});
  },{name:'Баня на Степной'},undefined,{recipients:['42',42,'-100123456']});
  assert.equal(response.status,200);
  assert.deepEqual(sent.map(m=>m.chat_id),['42','-100123456']);
  for(const message of sent){
    const md=message.rich_message.markdown;
    assert.match(md,/\| Услуга \| Кол-во \| Сумма \|\n\| :--- \| ---: \| ---: \|\n\| Аренда бани/);
    assert.match(md,/\| Чайник чая · на выбор \| 2 \| 600 ₽ \|/);
    assert.match(md,/Чан · одна затопка/);
    assert.match(md,/Подогрев чана/);
    assert.match(md,/Итого:/);
    assert.match(md,/`\+79991234567`/);
    assert.match(md,/Чай \\& веник\\!/);
    assert.equal(message.reply_markup.inline_keyboard[0][0].copy_text.text,'+79991234567');
  }
});
test('empty or invalid recipients do not send or fall back to legacy chat ID',async()=>{
  assert.deepEqual(telegramRecipients({},['42',42,'-100123456']),['42','-100123456']);
  assert.throws(()=>telegramRecipients({},['42','@wrong']));
  assert.equal((await handleBooking(request(),{...env,TELEGRAM_CHAT_ID:'42'},prices,noSend)).status,503);
  assert.equal((await handleBooking(request(),{...env,TELEGRAM_RECIPIENTS_JSON:'{"id":42}'},prices,noSend)).status,503);
});
test('a booking above the twenty-person capacity is rejected without sending a Telegram message',async()=>{
  const response=await handleBooking(request({booking:{...booking,guests:21}}),env,prices,noSend,{},undefined,{recipients:['42']});
  assert.equal(response.status,400);
  assert.match((await response.json()).error,/20/);
});
test('public booking ignores client-selected personal discounts and applies eligible morning tariff automatically',async()=>{
  const p=structuredClone(prices);p.holiday.from='2099-12-01';p.holiday.through='2100-01-11';
  let markdown;
  const response=await handleBooking(request({booking:{...booking,start:'10:00',hours:4,morning:false,discount:'loyal',quantities:{}}}),env,p,async(url,opts)=>{
    markdown=JSON.parse(opts.body).rich_message.markdown;return Response.json({ok:true});
  },{},undefined,{recipients:['42']});
  assert.equal(response.status,200);assert.match(markdown,/Утренний тариф/);assert.doesNotMatch(markdown,/Постоянный клиент/);
});
test('older relay gets MarkdownV2 fallback only after a definite 404; partial delivery does not trigger a retry',async()=>{
  const calls=[];
  const response=await handleBooking(request(),env,prices,async(url,opts)=>{
    const payload=JSON.parse(opts.body);calls.push([url,payload]);
    if(payload.chat_id==='42'&&url.endsWith('/sendRichMessage'))return Response.json({ok:false,description:'Unknown Telegram route'},{status:404});
    if(payload.chat_id==='43')throw Error('network error');
    return Response.json({ok:true});
  },{},undefined,{recipients:['42','43']});
  assert.equal(response.status,200);
  assert.equal(calls.length,3);
  const fallback=calls.find(([url])=>url.endsWith('/sendMessage'))[1];
  assert.equal(fallback.parse_mode,'MarkdownV2');
  assert.match(fallback.text,/```\nУслуга/);
  assert.equal(fallback.reply_markup.inline_keyboard[0][0].copy_text.text,'+79991234567');
});
test('the full current service catalogue and maximum-length comment fit in the legacy message',()=>{
  const quantities=Object.fromEntries(prices.groups.flatMap(group=>group.items).map(item=>[item.id,100]));
  const result=calculate(prices,{...booking,quantities,guests:100,hours:24});
  const msg=createBookingMessages({result,siteConfig:{name:'Баня на Степной'},phone,name:'А'.repeat(80),comment:'А'.repeat(1000)});
  assert.ok(msg.plain.text.length<4096);
  assert.ok(msg.rich.rich_message.markdown.includes('А'.repeat(1000)));
});
test('Turnstile requires successful server verification and rejects missing or incorrect tokens',async()=>{
  const captchaEnv={...env,TURNSTILE_SITE_KEY:'public-key',TURNSTILE_SECRET_KEY:'secret-key'};
  let sent=0,checked=0;
  const send=async()=>{sent++;return Response.json({ok:true})};
  const verifyCaptcha=async(url,opts)=>{
    checked++;assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(opts.body.get('secret'),'secret-key');
    assert.equal(opts.body.get('response'),'valid-token');
    return Response.json({success:true,action:'booking',hostname:'banya.example'});
  };
  assert.equal((await handleBooking(request(),captchaEnv,prices,send,{},undefined,{recipients:['42'],verifyCaptcha})).status,403);
  assert.equal(sent,0);assert.equal(checked,0);
  assert.equal((await handleBooking(request({captchaToken:'valid-token'}),captchaEnv,prices,send,{},undefined,{recipients:['42'],verifyCaptcha:async()=>Response.json({success:true,action:'other',hostname:'banya.example'})})).status,403);
  assert.equal((await handleBooking(request({captchaToken:'valid-token'}),captchaEnv,prices,send,{},undefined,{recipients:['42'],verifyCaptcha})).status,200);
  assert.equal(sent,1);assert.equal(checked,1);
  const config=await bookingPublicConfig(captchaEnv).json();
  assert.deepEqual(config,{captcha:{required:true,configured:true,siteKey:'public-key'}});
  assert.equal(JSON.stringify(config).includes('secret-key'),false);
});
test('rate limiter rejects the ninth attempt and expires the window',()=>{
  for(let i=0;i<8;i++)assert.equal(allowBookingRequest('test-client',1000),true);
  assert.equal(allowBookingRequest('test-client',1000),false);
  assert.equal(allowBookingRequest('test-client',601001),true);
  assert.equal(allowBookingRequest('another-client',1000),true);
});
test('relay accepts authenticated rich message route',async()=>{
  const key='test_key_0123456789_abcdefghijklm';
  const response=await handleTelegramRelay(new Request('https://relay.example/bot/sendRichMessage',{method:'POST',headers:{'X-Tracker-Relay-Key':key,'X-Tracker-Bot-Token':env.TELEGRAM_BOT_TOKEN},body:'{}'}),{RELAY_KEY:key},async(url)=>{
    assert.match(url,/\/sendRichMessage$/);return Response.json({ok:true});
  });
  assert.equal(response.status,200);
});
