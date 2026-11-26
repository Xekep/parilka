export const money = (n) => new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n)+' ₽';
export const isHoliday = (p,date) => date >= p.holiday.from && date <= p.holiday.through;
export function getContext(prices, date, holidayOverride=false) {
  const seasonal=isHoliday(prices,date), day=new Date(date+'T12:00:00').getDay();
  const weekend=day===0||day>=5||(seasonal&&(prices.holiday.holidayDates.includes(date)||holidayOverride));
  return {seasonal,day,weekend,tariff:seasonal?prices.holiday:prices.regular};
}
export function calculate(prices,input) {
  const date=String(input.date), start=String(input.start);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(new Date(date+'T12:00:00').getTime())||!/^([01]\d|2[0-3]):[0-5]\d$/.test(start))throw new Error('Укажите дату и время');
  const context=getContext(prices,date,Boolean(input.holidayOverride)),{seasonal,day,weekend,tariff}=context;
  const guests=Math.max(1,Math.min(100,Math.floor(Number(input.guests)||1)));
  const hours=Math.max(tariff.minHours,Math.min(24,Math.floor(Number(input.hours)||tariff.minHours)));
  const pkg=prices.regular.package;
  const eligiblePackage=!seasonal&&pkg.days.includes(day)&&guests<=pkg.maxGuests;
  const usePackage=Boolean(input.package)&&eligiblePackage&&hours===pkg.hours;
  const tier=tariff[weekend?'weekend':'weekday'].find(t=>t.maxGuests===null||guests<=t.maxGuests);
  const hourPrice=tier.hourly+(tier.perGuest||0)*guests;
  const rental=usePackage?pkg.price:hourPrice*hours;
  const [h,m]=start.split(':').map(Number), startHours=h+m/60;
  const morningEligible=seasonal&&startHours>=tariff.morning.from&&startHours+hours<=tariff.morning.until;
  const choice=['birthday','loyal'].includes(input.discount)?input.discount:'none';
  const morning=morningEligible&&Boolean(input.morning)&&choice!=='loyal'&&!usePackage;
  const percent=usePackage?0:morning?tariff.morning.discount+(choice==='birthday'?tariff.morning.birthdayExtra:0):prices.discounts[choice]||0;
  const lines=[{name:usePackage?pkg.title+' · акция':'Аренда бани · '+hours+' ч × '+money(hourPrice),price:rental}];
  const discount=Math.round(rental*percent)/100;
  if(discount) lines.push({name:morning?'Утренний тариф'+(choice==='birthday'?' + именинник':'')+' · −'+percent+'%':(choice==='birthday'?'Именинник':'Постоянный клиент')+' · −'+percent+'%',price:-discount,discount:true});
  const selected=[];
  for(const group of prices.groups)for(const item of group.items){
    const quantity=item.id==='tub'&&usePackage?0:Math.min(100,Math.max(0,Math.floor(Number(input.quantities?.[item.id])||0)));
    if(quantity){selected.push({id:item.id,name:item.name,quantity,price:item.price*quantity});lines.push({name:item.name+' × '+quantity,price:item.price*quantity});}
  }
  const total=lines.reduce((sum,line)=>sum+line.price,0);
  return {date,start,guests,hours,seasonal,weekend,eligiblePackage,usePackage,morningEligible,morning,percent,choice,selected,lines,total,hourPrice,minHours:tariff.minHours};
}
