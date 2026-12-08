import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {priceTableRows,googlePriceDownloadUrl,downloadPriceTable} from '../server/pricing-table.mjs';
import {priceListFromRows,calendarHolidayDates,createPricingRepository,seasonBounds} from '../server/pricing-source.mjs';
import {calculate,getContext} from '../public/pricing.mjs';
import {handleBooking} from '../server/booking.mjs';

const fallback=JSON.parse(await readFile(new URL('../public/prices.json',import.meta.url),'utf8'));
const file=await readFile(new URL('../price-list.xlsx',import.meta.url));
const originals=await priceTableRows(file);
const table=()=>structuredClone(originals);
const csv=rows=>rows.map(row=>Array.from({length:10},(_,i)=>'"'+String(row[i]??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
const calendar=(year,december='',january='')=>({year,months:Array.from({length:12},(_,i)=>({month:i+1,days:i===11?december:i===0?january:''}))});
const quote=(p,date,quantities={})=>calculate(p,{date,start:'14:00',guests:4,hours:4,quantities,discount:'none'});

test('root XLSX contains all original services, rates and seasonal settings',()=>{
  const p=priceListFromRows(originals,fallback,'2026-12-02');
  assert.deepEqual(p.regular.weekday,fallback.regular.weekday);
  assert.deepEqual(p.holiday.weekend,fallback.holiday.weekend);
  assert.deepEqual(p.regular.package,fallback.regular.package);
  assert.deepEqual(p.discounts,fallback.discounts);
  assert.equal(p.groups.flatMap(g=>g.items).length,fallback.groups.flatMap(g=>g.items).length);
  assert.deepEqual([p.holiday.from,p.holiday.through],['2026-12-01','2027-01-11']);
  assert.deepEqual(seasonBounds('2027-01-07','12-01','01-11'),{from:'2026-12-01',through:'2027-01-11'});
  assert.deepEqual(seasonBounds('2027-02-07','12-01','01-11'),{from:'2027-12-01',through:'2028-01-11'});
});
test('Google Sheet links and direct Drive XLSX links resolve to download endpoints',async()=>{
  assert.equal(googlePriceDownloadUrl('https://docs.google.com/spreadsheets/d/abc-123/edit#gid=42'),'https://docs.google.com/spreadsheets/d/abc-123/export?format=csv&gid=42');
  assert.equal(googlePriceDownloadUrl('https://drive.google.com/file/d/abc-123/view?usp=sharing'),'https://drive.google.com/uc?export=download&id=abc-123');
  assert.equal(googlePriceDownloadUrl('https://docs.google.com/spreadsheets/d/e/abc-123/pubhtml'),'https://docs.google.com/spreadsheets/d/e/abc-123/pub?output=csv&gid=0');
  assert.throws(()=>googlePriceDownloadUrl('https://example.org/prices.xlsx'));
  assert.equal((await downloadPriceTable('https://drive.google.com/file/d/a/view',async()=>new Response(file))).length,47);
});
test('the four service prices and annual season are applied by date, including transferred holidays',()=>{
  const rows=table();const tea=rows.find(r=>r[0]==='service:tea');tea.splice(3,4,'111','222','333','444');
  const p=priceListFromRows(rows,fallback,'2026-12-02');
  p.holiday.holidayDates=['2026-12-31','2027-01-04'];p.holiday.calendarYears=[2026,2027];
  for(const [date,key,price] of [['2026-11-30','regularWeekday',111],['2026-11-27','regularWeekend',222],['2026-12-02','holidayWeekday',333],['2026-12-04','holidayWeekend',444],['2026-12-31','holidayWeekend',444],['2027-01-04','holidayWeekend',444],['2027-12-01','holidayWeekday',333]]){
    const r=quote(p,date,{tea:2});assert.equal(r.rateKey,key);assert.equal(r.selected.find(s=>s.id==='tea').price,price*2);
  }
  assert.equal(getContext(p,'2026-11-04').rateKey,'regularWeekday');
  assert.equal(getContext(p,'2026-12-02',true).rateKey,'holidayWeekday');
});
test('calendar plus dates are holidays; shortened workdays marked with * are not holidays',()=>{
  const dates=calendarHolidayDates(calendar(2026,'25,26,30*,31+','1,2,3'),2026);
  assert.ok(dates.includes('2026-12-31'));assert.equal(dates.includes('2026-12-30'),false);assert.ok(dates.includes('2026-01-01'));
});
test('server refreshes the sheet and calendar periodically, keeps last good cache when invalid, and reuses it on restart',async()=>{
  let now=Date.parse('2026-12-02T10:00:00Z'),mode='good',remoteCalls=0,calendarCalls=0,saved;
  const rows=table();rows.find(r=>r[0]==='service:tea')[5]='777';
  const settings={spreadsheetUrl:'https://docs.google.com/spreadsheets/d/123/edit',priceRefreshMinutes:10,calendarRefreshHours:24};
  const fetcher=async url=>{
    if(url.includes('xmlcalendar')){calendarCalls++;const year=Number(url.match(/ru\/(\d+)\//)[1]);return mode==='bad'?new Response('',{status:503}):Response.json(calendar(year,'31+','1,2,3,4,5,6,7,8'))}
    remoteCalls++;return mode==='bad'?new Response('<html>Sign in</html>'):new Response(csv(rows));
  };
  const options={fallback,loadLocal:async()=>originals,loadSettings:async()=>settings,fetcher,clock:()=>now,saveCache:async value=>{saved=structuredClone(value)}};
  const repo=createPricingRepository(options),first=await repo.get();
  assert.equal(quote(first,'2026-12-02',{tea:1}).selected[0].price,777);
  assert.equal(getContext(first,'2026-12-31').rateKey,'holidayWeekend');
  assert.deepEqual([remoteCalls,calendarCalls],[1,2]);
  await repo.get();assert.deepEqual([remoteCalls,calendarCalls],[1,2]);
  now+=11*60000;mode='bad';const stale=await repo.get();assert.equal(stale.version,first.version);assert.deepEqual([remoteCalls,calendarCalls],[2,2]);
  now+=24*3600000;const retained=await repo.get();assert.equal(quote(retained,'2026-12-02',{tea:1}).selected[0].price,777);assert.equal(getContext(retained,'2026-12-31').rateKey,'holidayWeekend');
  const restarted=createPricingRepository({...options,cache:saved});const restored=await restarted.get();assert.equal(quote(restored,'2026-12-02',{tea:1}).selected[0].price,777);
});
test('booking with an out-of-date price snapshot is rejected before sending an alert',async()=>{
  const p={...priceListFromRows(originals,fallback,'2026-12-02'),version:'fresh'};
  const req=new Request('http://localhost/api/booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone:'+79991234567',consent:'yes',priceVersion:'old',booking:{date:'2099-12-02',start:'10:00',hours:4,guests:4}})});
  const r=await handleBooking(req,{TELEGRAM_BOT_TOKEN:'test',TELEGRAM_RECIPIENTS_JSON:'["42"]'},p,()=>assert.fail('must not send stale estimate'));
  assert.equal(r.status,409);
});
test('spreadsheet tiers charge only extra guests and legacy morning start does not limit visits',()=>{
  const rows=table();
  rows.find(r=>r[0]==='morning_from')[7]='9';
  const p=priceListFromRows(rows,fallback,'2026-12-08');
  const input={date:'2026-12-12',start:'14:00',hours:4,guests:9,quantities:{}};
  assert.equal(calculate(p,input).total,12800);
  assert.equal(calculate(p,{...input,guests:10}).total,13600);
  assert.equal(calculate(p,{...input,start:'08:00',hours:6,guests:8}).total,14400);
  assert.equal(calculate(p,{...input,start:'08:00',hours:7,guests:8}).total,21000);
});
