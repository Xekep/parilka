import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculate,rentalRateComparison,MAX_GUESTS,bookingLocalNow,bookingLeadMinutes} from '../public/pricing.mjs';
import {handleBooking} from '../server/booking.mjs';
const prices=JSON.parse(readFileSync(new URL('../public/prices.json',import.meta.url)));
const siteConfig=JSON.parse(readFileSync(new URL('../public/config.json',import.meta.url)));
const base={date:'2026-11-30',start:'14:00',guests:4,hours:3,discount:'none',quantities:{}};
const cost=changes=>calculate(prices,{...base,...changes});
test('booking submission opens at 09:00 and closes at 22:00 Yekaterinburg time',async()=>{
  const env={TELEGRAM_BOT_TOKEN:'test',TELEGRAM_RECIPIENTS_JSON:'["42"]'};
  for(const [time,expected] of [['03:59:59',403],['04:00:00',200],['16:59:59',200],['17:00:00',403]]){
    const booking={...base,date:'2099-12-19',start:'10:00'};
    const request=new Request('https://banya.kiiko.ru/api/booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone:'+79991234567',consent:'yes',booking})});
    let sent=false;
    const response=await handleBooking(request,env,prices,async()=>{
      sent=true;
      return Response.json({ok:true});
    },siteConfig,undefined,{now:new Date('2026-12-18T'+time+'Z')});
    assert.equal(response.status,expected,time);
    assert.equal(sent,expected===200,time);
  }
});
test('booking lead time uses Yekaterinburg time, including the next local day',()=>{
 const now=new Date('2026-12-09T18:30:00Z');
 assert.equal(bookingLocalNow(now),'2026-12-09 23:30:00');
 assert.equal(bookingLeadMinutes('2026-12-09','23:29',now),-1);
 assert.equal(bookingLeadMinutes('2026-12-09','23:30',now),0);
 assert.equal(bookingLeadMinutes('2026-12-10','00:00',now),30);
 assert.equal(bookingLeadMinutes('2026-12-10','04:30',now),300);
});
test('booking API rejects a past start and accepts a future start less than five hours away',async()=>{
 const local=Date.parse(bookingLocalNow().replace(' ','T')+'Z');
 const requestAt=offset=>{
  const iso=new Date(local+offset*60000).toISOString();
  const booking={...base,date:iso.slice(0,10),start:iso.slice(11,16)};
  return new Request('http://localhost/api/booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone:'+79991234567',consent:'yes',booking})});
 };
 const env={TELEGRAM_BOT_TOKEN:'test',TELEGRAM_RECIPIENTS_JSON:'["42"]'};
 const rejected=await handleBooking(requestAt(-2),env,prices,()=>assert.fail('Past booking must not send'));
 assert.equal(rejected.status,400);
 assert.match((await rejected.json()).error,/уже прошло/);
 const allowed=await handleBooking(requestAt(120),env,prices,async()=>Response.json({ok:true}));
 assert.equal(allowed.status,200);
});
test('regular weekday and weekend rates; surcharge only for additional guests',()=>{
 assert.equal(cost({}).total,4500);
 assert.equal(cost({guests:5}).total,6000);
 assert.equal(cost({guests:11}).total,6600);
 assert.equal(cost({date:'2026-11-27',guests:11}).total,8100);
});
test('guest count cannot exceed capacity and calendar comparison uses actual rental savings',()=>{
 assert.equal(cost({guests:21}).guests,MAX_GUESTS);
 assert.equal(cost({guests:20}).total,12000);
 assert.deepEqual(rentalRateComparison(prices,cost({})),{package:false,current:1500,alternative:2000,savings:1500});
 assert.deepEqual(rentalRateComparison(prices,cost({date:'2026-11-27'})),{package:false,current:2000,alternative:1500,savings:-1500});
 assert.deepEqual(rentalRateComparison(prices,cost({date:'2026-12-03',start:'10:00',hours:4})),{package:false,current:2000,alternative:2400,savings:1600});
 assert.deepEqual(rentalRateComparison(prices,cost({hours:4,package:true})),{package:true,savings:3000});
});
test('season switches inclusively and enforces four-hour minimum',()=>{
 assert.equal(cost({date:'2026-12-01',guests:8}).total,10000);
 assert.equal(cost({date:'2026-12-01',guests:9}).total,10800);
 assert.equal(cost({date:'2027-01-01',guests:8}).total,12000);
 assert.equal(cost({date:'2027-01-11',guests:8}).total,10000);
 assert.equal(cost({date:'2027-01-12',guests:8}).total,6000);
});
test('package includes one tub and cannot combine with loyalty',()=>{
 const result=cost({hours:4,guests:8,package:true,discount:'loyal',quantities:{tub:1,heat:1,birch:2}});
 assert.equal(result.total,10500);
 assert.equal(result.usePackage,true);
 assert.equal(result.percent,0);
 assert.equal(cost({date:'2026-11-27',hours:4,package:true}).usePackage,false);
});
test('tub add-ons automatically add one tub unless it is included in the package',()=>{
 const heat=cost({quantities:{heat:1}});
 assert.equal(heat.quantities.tub,1);
 assert.equal(heat.total,11500);
 assert.equal(cost({quantities:{tubScent:1}}).total,11000);
 assert.equal(cost({quantities:{heat:1,tubScent:1}}).total,13000);
 const singleTub=cost({quantities:{tub:2,heat:1}});
 assert.equal(singleTub.quantities.tub,1);
 assert.equal(singleTub.total,11500);
 const repeatHeat=cost({quantities:{tub:99,heat:2}});
 assert.equal(repeatHeat.quantities.tub,1);
 assert.equal(repeatHeat.quantities.heat,2);
 assert.equal(repeatHeat.total,13500);
 const packageWithAddons=cost({hours:4,package:true,quantities:{heat:1,tubScent:1}});
 assert.equal(packageWithAddons.total,11500);
 assert.equal(packageWithAddons.quantities.tub,0);
 assert.equal(packageWithAddons.selected.some(item=>item.id==='tub'),false);
});
test('holiday weekend extra guests cost 200 per extra guest per hour',()=>{
 for(const [guests,hour,total] of [[8,3000,12000],[9,3200,12800],[10,3400,13600],[11,3600,14400]]){
  const result=cost({date:'2026-12-12',start:'14:00',guests,hours:4});
  assert.equal(result.hourPrice,hour);assert.equal(result.total,total);
 }
});
test('morning visit must end no later than 14:00; birthday can combine',()=>{
 assert.equal(cost({date:'2026-12-01',start:'08:00',hours:6}).total,12000);
 assert.equal(cost({date:'2026-12-01',start:'09:00',hours:5}).total,10000);
 assert.equal(cost({date:'2026-12-01',start:'08:00',hours:7}).total,17500);
 assert.equal(cost({date:'2026-12-01',start:'09:00',hours:7}).total,17500);
 assert.equal(cost({date:'2026-12-01',start:'10:00',hours:5}).total,12500);
 assert.equal(cost({date:'2026-12-01',start:'10:00',hours:4}).total,8000);
 assert.equal(cost({date:'2026-12-01',start:'10:00',hours:4,morning:false}).total,8000);
 assert.equal(cost({date:'2026-12-01',start:'10:00',hours:4,morning:true}).total,8000);
 assert.equal(cost({date:'2026-12-01',start:'10:00',hours:4,morning:true,discount:'birthday',quantities:{tea:2}}).total,8100);
 assert.equal(cost({date:'2026-12-01',start:'10:01',hours:4,morning:true}).total,10000);
 assert.equal(cost({date:'2026-12-01',start:'09:00',hours:4,morning:true,discount:'loyal'}).total,9000);
});
test('Telegram message includes recalculated total, phone and comment; missing configuration is explicit',async()=>{
 const booking={...base,date:'2099-11-30',guests:4,quantities:{tea:2}};
 const create=()=>new Request('http://localhost/api/booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Тест',phone:'+79991234567',comment:'Чай с собой',consent:'yes',booking})});
 assert.equal((await handleBooking(create(),{},prices)).status,503);
 let sent;
 const mock=async(url,options)=>{sent=JSON.parse(options.body);return Response.json({ok:true})};
 const response=await handleBooking(create(),{TELEGRAM_BOT_TOKEN:'test',TELEGRAM_RECIPIENTS_JSON:'["42"]'},prices,mock);
 assert.equal(response.status,200);
 assert.match(sent.rich_message.markdown,/\+79991234567/);
 assert.match(sent.rich_message.markdown,/Чай с собой/);
 assert.match(sent.rich_message.markdown,/Чайник чая/);
 assert.match(sent.rich_message.markdown,/Итого:/);
 assert.equal(sent.reply_markup.inline_keyboard[0][0].copy_text.text,'+79991234567');
 assert.equal(sent.chat_id,'42');
});
test('server adds a missing tub to the confirmed booking and uses site name',async()=>{
 const booking={...base,date:'2099-11-30',quantities:{heat:1}};
 const request=new Request('http://localhost/api/booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone:'+79991234567',consent:'yes',booking})});
 let sent;
 const mock=async(url,options)=>{sent=JSON.parse(options.body);return Response.json({ok:true})};
 const response=await handleBooking(request,{TELEGRAM_BOT_TOKEN:'test',TELEGRAM_RECIPIENTS_JSON:'["42"]'},prices,mock,{name:'Баня на Степной',timeZone:'Asia/Yekaterinburg'});
 assert.equal(response.status,200);
 assert.match(sent.rich_message.markdown,/Баня на Степной/);
 assert.match(sent.rich_message.markdown,/Чан · одна затопка/);
 assert.match(sent.rich_message.markdown,/Подогрев чана/);
});
