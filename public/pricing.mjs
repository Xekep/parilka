export const money = (n) => new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n)+' ₽';
export const MAX_GUESTS=20;
export function bookingLocalNow(now=new Date(),timeZone='Asia/Yekaterinburg'){
  return new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(now);
}
export function bookingLeadMinutes(date,start,now=new Date(),timeZone='Asia/Yekaterinburg'){
  const localNow=Date.parse(bookingLocalNow(now,timeZone).replace(' ','T')+'Z')+now.getMilliseconds();
  return (Date.parse(date+'T'+start+':00Z')-localNow)/60000;
}
export function bookingSubmissionStatus(config,now=new Date()){
  const hours=config.bookingSubmissionHours;
  if(!hours)return {open:true,hours:''};
  const time=bookingLocalNow(now,config.timeZone).slice(11,16);
  const open=time>=hours.from&&time<hours.until;
  return {
    open,
    hours:hours.from+'–'+hours.until,
    message:open?'':'Приём заявок закрыт. Подать заявку можно с '+hours.from+' до '+hours.until+' по Екатеринбургу.'
  };
}
export const isHoliday = (p,date) => {
  const {seasonStart,seasonEnd}=p.holiday;
  if(!seasonStart||!seasonEnd)return date>=p.holiday.from&&date<=p.holiday.through;
  const day=date.slice(5);return seasonStart>seasonEnd?day>=seasonStart||day<=seasonEnd:day>=seasonStart&&day<=seasonEnd;
};
export function getContext(prices, date, holidayOverride=false) {
  const seasonal=isHoliday(prices,date), day=new Date(date+'T12:00:00').getDay();
  const hasCalendar=prices.holiday.calendarYears?.includes(Number(date.slice(0,4)))??false;
  const newYearFallback=!hasCalendar&&prices.holiday.calendarYears&&date.slice(5)>='01-01'&&date.slice(5)<='01-08';
  const weekend=day===0||day>=5||(seasonal&&(prices.holiday.holidayDates.includes(date)||newYearFallback||(!hasCalendar&&holidayOverride)));
  const rateKey=seasonal?(weekend?'holidayWeekend':'holidayWeekday'):(weekend?'regularWeekend':'regularWeekday');
  return {seasonal,day,weekend,rateKey,hasCalendar,tariff:seasonal?prices.holiday:prices.regular};
}
export const serviceUnitPrice=(item,rateKey)=>item.rates?.[rateKey]??item.price;
export const serviceQuantityLimit=id=>id==='tub'?1:100;
export function rentalHourlyRate(prices,seasonal,weekend,guests){
  const tariff=seasonal?prices.holiday:prices.regular;
  const tiers=tariff[weekend?'weekend':'weekday'];
  const index=tiers.findIndex(t=>t.maxGuests===null||guests<=t.maxGuests);
  const tier=tiers[index];
  // The flat tier already includes the guests in the preceding non-surcharge band.
  let firstSurcharge=index;
  while(firstSurcharge>0&&tiers[firstSurcharge-1].perGuest>0)firstSurcharge--;
  const included=firstSurcharge>0?(tiers[firstSurcharge-1].maxGuests||0):0;
  return tier.hourly+(tier.perGuest||0)*Math.max(0,guests-included);
}
export function rentalRateComparison(prices,result){
  const round=n=>Math.round(n*100)/100;
  if(result.usePackage){
    const included=prices.groups.flatMap(g=>g.items).filter(item=>result.included.includes(item.id));
    const separate=result.hourPrice*result.hours+included.reduce((sum,item)=>sum+serviceUnitPrice(item,result.rateKey),0);
    return {package:true,savings:round(separate-prices.regular.package.price)};
  }
  const factor=1-result.percent/100;
  const current=round(result.hourPrice*factor);
  const altHourly=rentalHourlyRate(prices,result.seasonal,!result.weekend,result.guests);
  const alternative=round(altHourly*factor);
  const net=hourly=>round(hourly*result.hours-Math.round(hourly*result.hours*result.percent)/100);
  return {package:false,current,alternative,savings:round(net(altHourly)-net(result.hourPrice))};
}
export function normalizeQuantities(prices,inputQuantities={},included=[]){
  const items=prices.groups.flatMap(group=>group.items);
  const includedIds=new Set(included);
  const quantities=Object.fromEntries(items.map(item=>[item.id,includedIds.has(item.id)?0:Math.min(serviceQuantityLimit(item.id),Math.max(0,Math.floor(Number(inputQuantities?.[item.id])||0)))]));
  // Add one required service when a paid add-on is selected without it.
  // Included package services satisfy the dependency without an extra charge.
  for(let pass=0;pass<items.length;pass++){
    let changed=false;
    for(const item of items){
      if(quantities[item.id]>0&&item.requires&&Object.hasOwn(quantities,item.requires)&&!includedIds.has(item.requires)&&quantities[item.requires]===0){
        quantities[item.requires]=1;changed=true;
      }
    }
    if(!changed)break;
  }
  return quantities;
}
export function calculate(prices,input) {
  const date=String(input.date), start=String(input.start);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(new Date(date+'T12:00:00').getTime())||!/^([01]\d|2[0-3]):[0-5]\d$/.test(start))throw new Error('Укажите дату и время');
  const context=getContext(prices,date,Boolean(input.holidayOverride)),{seasonal,day,weekend,rateKey,tariff}=context;
  const guests=Math.max(1,Math.min(MAX_GUESTS,Math.floor(Number(input.guests)||1)));
  const hours=Math.max(tariff.minHours,Math.min(24,Math.floor(Number(input.hours)||tariff.minHours)));
  const pkg=prices.regular.package;
  const eligiblePackage=!seasonal&&pkg.days.includes(day)&&guests<=pkg.maxGuests;
  const usePackage=Boolean(input.package)&&eligiblePackage&&hours===pkg.hours;
  const included=usePackage?(pkg.included??['tub']):[];
  const quantities=normalizeQuantities(prices,input.quantities,included);
  const hourPrice=rentalHourlyRate(prices,seasonal,weekend,guests);
  const rental=usePackage?pkg.price:hourPrice*hours;
  const [h,m]=start.split(':').map(Number);
  const morningEligible=seasonal&&(h*60+m+hours*60<=tariff.morning.until*60);
  const choice=['birthday','loyal'].includes(input.discount)?input.discount:'none';
  const morning=morningEligible&&choice!=='loyal'&&!usePackage;
  const percent=usePackage?0:morning?tariff.morning.discount+(choice==='birthday'?tariff.morning.birthdayExtra:0):prices.discounts[choice]||0;
  const lines=[{name:usePackage?pkg.title+' · акция':'Аренда бани · '+hours+' ч × '+money(hourPrice),price:rental}];
  const discount=Math.round(rental*percent)/100;
  if(discount) lines.push({name:morning?'Утренний тариф'+(choice==='birthday'?' + именинник':'')+' · −'+percent+'%':(choice==='birthday'?'Именинник':'Постоянный клиент')+' · −'+percent+'%',price:-discount,discount:true});
  const selected=[];
  for(const group of prices.groups)for(const item of group.items){
    const quantity=quantities[item.id];
    if(quantity){const unitPrice=serviceUnitPrice(item,rateKey),price=Math.round(unitPrice*quantity*100)/100;selected.push({id:item.id,name:item.name,quantity,price});lines.push({name:item.name+' × '+quantity,price});}
  }
  const total=lines.reduce((sum,line)=>sum+line.price,0);
  return {date,start,guests,hours,seasonal,weekend,rateKey,eligiblePackage,usePackage,included,quantities,morningEligible,morning,percent,choice,selected,lines,total,hourPrice,minHours:tariff.minHours};
}
