import {downloadPriceTable} from './pricing-table.mjs';

const priceHeaders=['Код','Название','Группа','Пн–Чт','Пт–Вс','Дек–янв Пн–Чт','Дек–янв Пт–Вс','Значение','Требует'];
const rateKeys=['regularWeekday','regularWeekend','holidayWeekday','holidayWeekend'];
function priceNumber(value,min=0,max=10000000,integer=false){
  const raw=String(value??'').trim().replace(/[\s\u00a0₽]/g,'').replace(',','.');
  if(!/^\d+(?:\.\d+)?$/.test(raw))throw Error('Invalid price or setting');
  const n=Number(raw);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error('Invalid price or setting');return n;
}
function padded(n){return String(n).padStart(2,'0')}
function validSeasonDate(m,d){const date=new Date(Date.UTC(2000,m-1,d));return date.getUTCMonth()===m-1&&date.getUTCDate()===d}
export function seasonBounds(today,start,end){
  const year=Number(today.slice(0,4)),cross=start>end;
  const firstYear=cross&&today.slice(5)<=end?year-1:year;
  return {from:firstYear+'-'+start,through:(firstYear+(cross?1:0))+'-'+end};
}
export function priceListFromRows(rows,fallback,today){
  const header=rows[0]||[],columns=Object.fromEntries(priceHeaders.map(name=>[name,header.findIndex(cell=>String(cell??'').trim()===name)]));
  if(priceHeaders.some(name=>columns[name]<0))throw Error('Missing price table headers');
  const entries=new Map();
  for(const row of rows.slice(1)){
    const read=name=>String(row[columns[name]]??'').trim(),code=read('Код');
    if(!code)continue;if(entries.has(code))throw Error('Duplicate price table code');
    entries.set(code,{code,name:read('Название'),group:read('Группа'),rates:priceHeaders.slice(3,7).map(read),value:read('Значение'),requires:read('Требует')});
  }
  const get=code=>{const row=entries.get(code);if(!row)throw Error('Missing price table row: '+code);return row};
  const n=(code,min=0,max=10000000,integer=false)=>priceNumber(get(code).value,min,max,integer);
  const rate=(code,index,min=0,max=10000000,integer=false)=>priceNumber(get(code).rates[index],min,max,integer);
  function tiers(index){
    const bands=[['rent_1_4',4,0],['rent_5_8',8,0],['rent_9_10',10,rate('surcharge_9_10',index)],['rent_11_plus',null,rate('surcharge_11_plus',index)]];
    const list=[];for(const [code,maxGuests,perGuest] of bands){const hourly=rate(code,index);const last=list.at(-1);if(last&&last.hourly===hourly&&(last.perGuest||0)===perGuest)last.maxGuests=maxGuests;else list.push({maxGuests,hourly,...(perGuest?{perGuest}:{})})}return list;
  }
  const minRegular=rate('min_hours',0,1,24,true),minHoliday=rate('min_hours',2,1,24,true);
  if(rate('min_hours',1,1,24,true)!==minRegular||rate('min_hours',3,1,24,true)!==minHoliday)throw Error('Minimum hours must match within each season');
  const sm=n('season_start_month',1,12,true),sd=n('season_start_day',1,31,true),em=n('season_end_month',1,12,true),ed=n('season_end_day',1,31,true);
  if(!validSeasonDate(sm,sd)||!validSeasonDate(em,ed))throw Error('Invalid season dates');
  const seasonStart=padded(sm)+'-'+padded(sd),seasonEnd=padded(em)+'-'+padded(ed);
  const groupMap=new Map(),ids=new Set();
  for(const entry of entries.values())if(entry.code.startsWith('service:')){
    const id=entry.code.slice(8);if(!/^[A-Za-z0-9_-]{1,50}$/.test(id)||!entry.name||!entry.group)throw Error('Invalid service row');
    ids.add(id);
    if(!groupMap.has(entry.group))groupMap.set(entry.group,{title:entry.group,icon:fallback.groups.find(g=>g.title===entry.group)?.icon||'·',items:[]});
    const rates=Object.fromEntries(rateKeys.map((key,i)=>[key,priceNumber(entry.rates[i])]));
    groupMap.get(entry.group).items.push({id,name:entry.name,price:rates.regularWeekday,rates,...(entry.requires?{requires:entry.requires}:{})});
  }
  if(!ids.size)throw Error('No services in the table');
  for(const group of groupMap.values())for(const item of group.items)if(item.requires&&(!ids.has(item.requires)||item.requires===item.id))throw Error('Invalid service dependency');
  const included=get('package_included').value.split(',').map(s=>s.trim()).filter(Boolean);if(included.some(id=>!ids.has(id)))throw Error('Invalid included service');
  const morning={from:n('morning_from',0,23,true),until:n('morning_until',1,24,true),discount:n('morning_discount',0,100),birthdayExtra:n('morning_birthday_extra',0,100)};
  if(morning.from>=morning.until||morning.discount+morning.birthdayExtra>100)throw Error('Invalid morning tariff');
  return {currency:'₽',regular:{minHours:minRegular,weekday:tiers(0),weekend:tiers(1),package:{title:get('package_price').name,price:rate('package_price',0),hours:n('package_hours',minRegular,24,true),maxGuests:n('package_guests',1,100,true),days:[1,2,3,4],included}},
    holiday:{...seasonBounds(today,seasonStart,seasonEnd),seasonStart,seasonEnd,minHours:minHoliday,weekday:tiers(2),weekend:tiers(3),holidayDates:[...(fallback.holiday.holidayDates||[])],morning},
    discounts:{birthday:n('birthday_discount',0,100),loyal:n('loyal_discount',0,100),birthdayDays:n('birthday_days',0,365,true)},groups:[...groupMap.values()]};
}
export function calendarHolidayDates(value,year){
  if(Number(value.year)!==year||!Array.isArray(value.months)||value.months.length!==12)throw Error('Invalid production calendar');
  const dates=new Set(),months=new Set();
  for(const entry of value.months){
    const month=Number(entry.month);if(!Number.isInteger(month)||month<1||month>12||months.has(month)||typeof entry.days!=='string')throw Error('Invalid calendar month');months.add(month);
    for(const day of entry.days.split(',').map(s=>s.trim()).filter(Boolean)){
      const match=day.match(/^(\d{1,2})([+*])?$/);if(!match||!validSeasonDate(month,Number(match[1])))throw Error('Invalid calendar date');
      // An asterisk marks a shortened working day; plus marks transferred days off.
      if(match[2]!=='*')dates.add(year+'-'+padded(month)+'-'+padded(Number(match[1])));
    }
  }
  return [...dates].sort();
}
const priceDay=(now,zone)=>new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
async function priceVersion(value){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('').slice(0,24)}

export function createPricingRepository({fallback,loadLocal,loadSettings,cache={},saveCache=async()=>{},fetcher=fetch,clock=Date.now,timeZone='Asia/Yekaterinburg',warn=()=>{}}){
  let local=fallback,remote=null,remoteUrl='',remoteAttempt=0,lastLocal=0,flight=null,latest=null;
  let config={spreadsheetUrl:'',priceRefreshMinutes:10,calendarRefreshHours:24};
  const stored={remote:cache.remote||null,calendars:cache.calendars||{}};
  const calendarAttempts=new Map();
  async function refresh(){
    const now=clock(),today=priceDay(now,timeZone),year=Number(today.slice(0,4));
    try{config={...config,...await loadSettings()}}catch{warn('Unable to read pricing-source.json; retaining previous settings')}
    const interval=Math.max(1,Number(config.priceRefreshMinutes)||10)*60000,calendarInterval=Math.max(1,Number(config.calendarRefreshHours)||24)*3600000;
    const url=String(config.spreadsheetUrl||'').trim();let changed=false;const jobs=[];
    if(!lastLocal||now-lastLocal>=interval){lastLocal=now;jobs.push((async()=>{try{local=priceListFromRows(await loadLocal(),fallback,today)}catch{warn('Local price table invalid; retaining last valid prices')}})())}
    if(url!==remoteUrl){remote=null;remoteAttempt=0;remoteUrl=url;if(url&&stored.remote?.url===url){try{remote=priceListFromRows(stored.remote.rows,fallback,today);remoteAttempt=stored.remote.fetchedAt||0}catch{}}}
    if(url&&(!remoteAttempt||now-remoteAttempt>=interval)){
      remoteAttempt=now;jobs.push((async()=>{try{const rows=await downloadPriceTable(url,fetcher);remote=priceListFromRows(rows,fallback,today);stored.remote={url,rows,fetchedAt:now};changed=true}catch{warn('Google price table unavailable or invalid; retaining last valid prices')}})());
    }
    for(const y of [year,year+1]){
      const cached=stored.calendars[y];const last=calendarAttempts.get(y)||cached?.fetchedAt||0;
      if(last&&now-last<calendarInterval)continue;
      calendarAttempts.set(y,now);
      jobs.push((async()=>{try{
        const response=await fetcher('https://www.xmlcalendar.ru/data/ru/'+y+'/calendar.json',{signal:AbortSignal.timeout(8000),cache:'no-store'});
        if(!response.ok)throw Error('Calendar unavailable');
        const days=calendarHolidayDates(await response.json(),y);stored.calendars[y]={days,fetchedAt:now};changed=true;
      }catch{warn('Production calendar unavailable for '+y+'; retaining cached dates')}})());
    }
    await Promise.all(jobs);
    if(changed){try{await saveCache(stored)}catch{warn('Unable to persist pricing cache')}}
    const next=structuredClone(remote||local);
    if(next.holiday.seasonStart&&next.holiday.seasonEnd)Object.assign(next.holiday,seasonBounds(today,next.holiday.seasonStart,next.holiday.seasonEnd));
    const years=Object.keys(stored.calendars).filter(y=>Array.isArray(stored.calendars[y]?.days)).map(Number).sort();
    const holidays=(next.holiday.holidayDates||[]).filter(date=>!years.includes(Number(date.slice(0,4))));
    for(const y of years)holidays.push(...stored.calendars[y].days);
    next.holiday.holidayDates=[...new Set(holidays)].sort();next.holiday.calendarYears=years;
    next.version=await priceVersion(next);latest=next;return next;
  }
  return {get(){if(!flight)flight=refresh().finally(()=>{flight=null});return flight},peek(){return latest}};
}
