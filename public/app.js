import {initMap} from './map.mjs';
import {money,getContext,calculate,serviceUnitPrice,serviceQuantityLimit,rentalRateComparison,MAX_GUESTS,bookingLocalNow,bookingLeadMinutes,bookingSubmissionStatus} from './pricing.mjs';
const $=id=>document.getElementById(id);
const [config,prices]=await Promise.all([fetch('/config.json').then(r=>r.json()),fetch('/prices.json').then(r=>r.json())]);
document.title=config.name+' — '+(config.locationLabel||config.subtitle);
document.querySelector('meta[name="description"]').content=config.name+' — '+config.subtitle.toLowerCase()+', горячий чан и отдых на природе. '+config.address+'.';
document.querySelectorAll('[data-name]').forEach(el=>el.textContent=config.name);
document.querySelectorAll('[data-subtitle]').forEach(el=>el.textContent=config.subtitle);
document.querySelectorAll('[data-location]').forEach(el=>el.textContent=config.locationLabel||config.subtitle);
$('address').textContent=config.address;$('demoAddress').hidden=!config.demoAddress;
if(config.openingHours)$('openingHours').textContent=config.openingHours;
const submissionHours=bookingSubmissionStatus(config).hours;
if(submissionHours)$('bookingSubmissionHours').textContent=submissionHours;
if(config.bookingProcessingHours)$('bookingProcessingHours').textContent=config.bookingProcessingHours;
initMap($('map'),config);$('route').href=config.map.routeUrl;
if(config.phone){
  const link=document.createElement('a');
  link.href='tel:'+config.phone.replace(/[^\d+]/g,'');
  link.textContent=config.phone;
  $('contactPhone').append(link);
  $('adminContact').hidden=false;
}
$('year').textContent=new Date().getFullYear();
$('heroPrice').textContent=money(Math.min(...prices.regular.weekday.map(t=>t.hourly)));
$('heroDuration').textContent='От '+Math.min(prices.regular.minHours,prices.holiday.minHours)+' ч';
$('packageHint').textContent='Пн–чт · '+prices.regular.package.hours+' ч · до '+prices.regular.package.maxGuests+' гостей';
const menuButton=$('menuButton'),mobileNav=$('mobileNav');
if(menuButton&&mobileNav){
function setMenu(open){mobileNav.hidden=!open;menuButton.setAttribute('aria-expanded',String(open));menuButton.setAttribute('aria-label',open?'Закрыть меню':'Открыть меню')}
menuButton.addEventListener('click',()=>setMenu(mobileNav.hidden));
mobileNav.addEventListener('click',e=>{if(e.target.closest('a'))setMenu(false)});
document.addEventListener('click',e=>{if(!mobileNav.hidden&&!e.target.closest('.header'))setMenu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!mobileNav.hidden){setMenu(false);menuButton.focus()}});
matchMedia('(min-width: 961px)').addEventListener('change',e=>{if(e.matches)setMenu(false)});
}

const gallery=Array.isArray(config.gallery)?config.gallery.filter(p=>p&&p.src&&p.title):[];
const photoUrl=photo=>new URL(photo.src,location.origin+'/').href;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
if($('galleryGrid')&&$('lightbox')){
const dialog=$('lightbox'),thumbStrip=$('photoThumbnails'),stage=$('photoStage');
let largePhoto=$('largePhoto');
let photoIndex=0, opener=null,gesture=null,photoRevision=0;
const thumbs=[],cachedPhotos=new Map();
const photoTicks=$('photoTicks'),ticks=[];
for(let i=0;i<48;i++){const tick=document.createElement('span');ticks.push(tick);photoTicks.append(tick)}
function updateTicks(index){
  const center=(index+.5)/Math.max(1,gallery.length);
  ticks.forEach((tick,i)=>{
    const distance=Math.abs((i+.5)/ticks.length-center);
    const amount=Math.max(0,1-distance*5.4);
    const shape=Math.sin(amount*Math.PI/2);
    tick.style.setProperty('--tick-height',(23+77*shape)+'%');
    tick.style.setProperty('--tick-opacity',String(.28+shape*.65));
  });
}
$('galleryCount').textContent=gallery.length+' фото';
// A small vertically moving frame expands to fill the viewport. The photo
// inside briefly stretches independently, then settles at its natural ratio.
function slideLayer(image){return image.closest('.zoom-layer')||image}
function settleSlide(container,active){
  const keep=slideLayer(active);
  for(const layer of [...container.children]){
    if(layer===keep){layer.getAnimations().forEach(a=>a.cancel());active.getAnimations().forEach(a=>a.cancel())}
    else if(layer.matches('img,.zoom-layer'))layer.remove();
  }
}
function zoomReplace(container,outgoing,incoming,direction){
  settleSlide(container,outgoing);
  const previous=slideLayer(outgoing);
  const frame=document.createElement('div');frame.className='zoom-layer';frame.append(incoming);
  container.append(frame);
  if(reducedMotion.matches||!frame.animate){previous.remove();return}
  const sign=direction<0?-1:1;
  const motion=frame.animate([
    {transform:'translateY('+(sign*64)+'%) scale(.12)',opacity:.85,offset:0,easing:'cubic-bezier(.15,.85,.3,1)'},
    {transform:'translateY(0) scale(.42)',opacity:1,offset:.40,easing:'cubic-bezier(.76,0,.24,1)'},
    {transform:'translateY(0) scale(1)',opacity:1,offset:1}
  ],{duration:1150,easing:'linear'});
  incoming.animate([
    {transform:'scaleY(3.1)',offset:0},{transform:'scaleY(1)',offset:.40},{transform:'scaleY(1)',offset:1}
  ],{duration:1150,easing:'linear'});
  previous.animate([{filter:'brightness(1)'},{filter:'brightness(.62)',offset:.42},{filter:'brightness(.75)'}],{duration:1150,fill:'forwards'});
  motion.finished.then(()=>previous.remove(),()=>previous.remove());
}
function preloadPhoto(index){
  if(!gallery.length)return;
  const i=(index+gallery.length)%gallery.length;
  if(!cachedPhotos.has(i)){const img=new Image();img.src=photoUrl(gallery[i]);cachedPhotos.set(i,img)}
}
function centerThumb(index){
  const thumb=thumbs[index];if(!thumb)return;
  const left=thumb.offsetLeft-(thumbStrip.clientWidth-thumb.clientWidth)/2;
  thumbStrip.scrollTo({left,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
async function showPhoto(i,from=null){
  if(!gallery.length)return;
  const direction=Math.sign(i-photoIndex),wasOpen=dialog.open,revision=++photoRevision;
  photoIndex=(i+gallery.length)%gallery.length;
  const photo=gallery[photoIndex];
  const caption=$('photoCaption');
  caption.textContent=photo.title;
  if(wasOpen&&direction&&!reducedMotion.matches&&caption.animate){
    caption.getAnimations().forEach(animation=>animation.cancel());
    caption.animate([{opacity:0,transform:'translateY('+Math.sign(direction)*16+'px)'},{opacity:1,transform:'translateY(0)'}],{duration:380,easing:'cubic-bezier(.18,.78,.3,1)'});
  }
  $('photoCount').textContent=String(photoIndex+1).padStart(2,'0')+' / '+String(gallery.length).padStart(2,'0');
  updateTicks(photoIndex);
  $('photoError').hidden=true;largePhoto.hidden=false;
  const incoming=wasOpen&&direction?new Image():largePhoto;
  incoming.className='photo-image';incoming.draggable=false;incoming.alt=photo.title;
  if(photo.width&&photo.height){incoming.width=photo.width;incoming.height=photo.height}else{incoming.removeAttribute('width');incoming.removeAttribute('height')}
  incoming.src=photoUrl(photo);
  thumbs.forEach((thumb,index)=>thumb.setAttribute('aria-current',String(index===photoIndex)));
  if(!dialog.open){
    opener=from||document.activeElement;
    document.documentElement.classList.add('lightbox-open');
    dialog.showModal();
    $('closePhoto').focus({preventScroll:true});
  }
  requestAnimationFrame(()=>centerThumb(photoIndex));
  preloadPhoto(photoIndex-1);preloadPhoto(photoIndex+1);
  if(incoming!==largePhoto){
    try{await incoming.decode()}catch{if(revision===photoRevision){largePhoto.hidden=true;$('photoError').hidden=false}return}
    if(!dialog.open||revision!==photoRevision)return;
    const outgoing=largePhoto;outgoing.removeAttribute('id');outgoing.setAttribute('aria-hidden','true');
    incoming.id='largePhoto';largePhoto=incoming;
    zoomReplace(stage,outgoing,incoming,direction);
  }
}
gallery.forEach((photo,i)=>{
  const b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Увеличить: '+photo.title);b.setAttribute('aria-haspopup','dialog');
  const img=document.createElement('img');img.src=photoUrl(photo);img.alt=photo.title;img.loading='lazy';img.decoding='async';
  if(photo.width&&photo.height){img.width=photo.width;img.height=photo.height}
  const s=document.createElement('span');s.className='gallery-caption';
  const title=document.createElement('span');title.textContent=photo.title;
  s.append(title);
  b.append(img,s);b.onclick=()=>showPhoto(i,b);$('galleryGrid').append(b);
  const thumb=document.createElement('button');thumb.type='button';thumb.className='photo-thumb';thumb.setAttribute('aria-label','Фото '+(i+1)+': '+photo.title);thumb.setAttribute('aria-current','false');
  const mini=img.cloneNode();mini.alt='';mini.loading='eager';mini.decoding='auto';
  if(photo.thumb)mini.src=new URL(photo.thumb,location.origin+'/').href;
  mini.addEventListener('error',()=>{if(mini.src!==img.src)mini.src=img.src},{once:true});
  thumb.append(mini);thumb.addEventListener('click',()=>showPhoto(i));
  thumb.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')updateTicks(i)});
  thumb.addEventListener('pointerleave',()=>updateTicks(photoIndex));
  thumbStrip.append(thumb);thumbs.push(thumb);
});
if(!gallery.length){$('galleryGrid').textContent='Фотографии скоро появятся.'}
$('prevPhoto').disabled=$('nextPhoto').disabled=gallery.length<2;
$('closePhoto').onclick=()=>dialog.close();$('prevPhoto').onclick=()=>showPhoto(photoIndex-1);$('nextPhoto').onclick=()=>showPhoto(photoIndex+1);
stage.addEventListener('error',event=>{if(event.target===largePhoto){largePhoto.hidden=true;$('photoError').hidden=false}},true);
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
dialog.addEventListener('close',()=>{
  document.documentElement.classList.remove('lightbox-open');gesture=null;photoRevision++;
  settleSlide(stage,largePhoto);
  if(opener instanceof HTMLElement&&opener.isConnected)opener.focus({preventScroll:true});
  opener=null;
});
dialog.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
  e.preventDefault();
  showPhoto(e.key==='Home'?0:e.key==='End'?gallery.length-1:photoIndex+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1));
});
stage.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0)return;
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY};
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointerup',e=>{
  if(!gesture||gesture.id!==e.pointerId)return;
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;gesture=null;
  const delta=Math.abs(dx)>Math.abs(dy)?dx:dy;
  if(Math.abs(delta)>45)showPhoto(photoIndex+(delta<0?1:-1));
});
stage.addEventListener('pointercancel',()=>{gesture=null});
let lastWheel=0;
stage.addEventListener('wheel',event=>{
  if(!dialog.open||event.ctrlKey)return;
  event.preventDefault();
  const delta=Math.abs(event.deltaY)>Math.abs(event.deltaX)?event.deltaY:event.deltaX;
  if(Math.abs(delta)<10||performance.now()-lastWheel<650)return;
  lastWheel=performance.now();showPhoto(photoIndex+(delta>0?1:-1));
},{passive:false});

}

// Keep the first screen still; use the configured hero image.
const heroPhoto=config.heroPhoto?.src?config.heroPhoto:gallery.find(photo=>photo.src===config.heroPhoto)||gallery[0];
if(heroPhoto){
  const image=$('heroImage');
  image.src=photoUrl(heroPhoto);image.alt=heroPhoto.title;
  if(heroPhoto.width&&heroPhoto.height){image.width=heroPhoto.width;image.height=heroPhoto.height}
}

// Subtle one-time editorial motion on imagery, without intercepting scrolling.
if(!reducedMotion.matches&&typeof IntersectionObserver==='function'){
  const revealObserver=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue;revealObserver.unobserve(entry.target);
      if(reducedMotion.matches)continue;
      entry.target.animate([{opacity:.72,transform:'translateY(18px)'},{opacity:1,transform:'translateY(0)'}],{duration:580,easing:'cubic-bezier(.2,.8,.2,1)',delay:Math.min(3,Number(entry.target.dataset.revealIndex)||0)*65});
    }
  },{threshold:.18});
  document.querySelectorAll('.experience article,.gallery button,.section-heading').forEach((el,index)=>{el.dataset.revealIndex=String(index%4);revealObserver.observe(el)});
}
const dformat=date=>new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric'}).format(new Date(date+'T12:00:00'));
const bookingTimeZone=config.timeZone||'Asia/Yekaterinburg';
const today=()=>bookingLocalNow(new Date(),bookingTimeZone).slice(0,10);
function make(tag,text,classname){let e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(classname)e.className=classname;return e}
// The desktop rail follows the section currently being viewed.
const railLinks=[...document.querySelectorAll('.rail-nav a, .rail-book')];
const railSections=railLinks.map(link=>({link,section:link.hash==='#top'?document.querySelector('.hero'):document.querySelector(link.hash)})).filter(entry=>entry.section);
function updateRail(){
  const line=Math.min(innerHeight*.32,200);
  const active=railSections.filter(({section})=>section.getBoundingClientRect().top<=line).sort((a,b)=>b.section.getBoundingClientRect().top-a.section.getBoundingClientRect().top)[0]??railSections[0];
  railSections.forEach(entry=>{if(entry===active)entry.link.setAttribute('aria-current','location');else entry.link.removeAttribute('aria-current')});
}
let railFrame=0;
function queueRail(){if(!railFrame)railFrame=requestAnimationFrame(()=>{railFrame=0;updateRail()})}
addEventListener('scroll',queueRail,{passive:true});addEventListener('resize',queueRail);updateRail();
const quantities={};const serviceElements=new Map();
$('guests').max=MAX_GUESTS;
const allServices=prices.groups.flatMap(group=>group.items);
function clearDependants(id){
  // Removing the base service also removes options that cannot be used without it.
  for(const item of allServices)if(item.requires===id&&quantities[item.id]>0){
    quantities[item.id]=0;clearDependants(item.id);
  }
}
for(const [index,group] of prices.groups.entries()){
  const detail=make('details',undefined,'services-group');detail.open=index===0;
  const summary=make('summary',group.title);detail.append(summary);
  for(const item of group.items){quantities[item.id]=0;
    const row=make('div',undefined,'service-row'), counter=make('div',undefined,'counter'),output=make('output','0'),minus=make('button','−'),plus=make('button','+');minus.type=plus.type='button';minus.setAttribute('aria-label','Убрать: '+item.name);plus.setAttribute('aria-label','Добавить: '+item.name);
    minus.onclick=()=>{quantities[item.id]=Math.max(0,quantities[item.id]-1);if(quantities[item.id]===0)clearDependants(item.id);update()};plus.onclick=()=>{quantities[item.id]=Math.min(serviceQuantityLimit(item.id),quantities[item.id]+1);update()};
    const amount=make('strong',money(item.price));counter.append(minus,output,plus);row.append(make('span',item.name),amount,counter);detail.append(row);serviceElements.set(item.id,{row,output,minus,plus,amount,item});
  }
  $('services').append(detail);
}
let current;
function state(){return {date:$('date').value,start:$('start').value,guests:+$('guests').value,hours:+$('hours').value,holidayOverride:$('holidayOverride').checked,package:$('package').checked,quantities:{...quantities}}}
function update(){
  const date=$('date'),start=$('start');
  const lead=bookingLeadMinutes(date.value,start.value,new Date(),bookingTimeZone);
  const valid=date.value&&start.value&&date.checkValidity()&&start.checkValidity()&&Number.isFinite(lead);
  const notice=$('calcNotice');
  if(!valid||lead<=0){
    current=null;notice.hidden=false;notice.classList.add('error');notice.classList.remove('warning');
    notice.textContent='Выберите доступную дату и время посещения.';
    $('seasonBadge').textContent='';$('rateComparison').textContent='';
    $('summaryDate').textContent='Дата и время не указаны';$('summaryLines').replaceChildren();$('total').textContent='—';$('mobileTotal').textContent='—';$('bookingMini').textContent='Заполните дату и время в калькуляторе.';
    return;
  }
  notice.hidden=lead>=300;
  notice.classList.remove('error');notice.classList.add('warning');
  notice.textContent=lead<300?'Желательно бронировать баню не менее чем за 5 часов до посещения.':'';
  const ctx=getContext(prices,$('date').value,$('holidayOverride').checked);
  $('hours').min=ctx.tariff.minHours;
  for(const field of [$('guests'),$('hours')])field.value=Math.max(Number(field.min),Math.min(Number(field.max),Math.floor(Number(field.value)||Number(field.min))));
  const eligible=!ctx.seasonal&&prices.regular.package.days.includes(ctx.day)&&+$('guests').value<=prices.regular.package.maxGuests;
  $('packageRow').hidden=!eligible;if(!eligible)$('package').checked=false;
  if($('package').checked){$('hours').value=prices.regular.package.hours;for(const id of prices.regular.package.included??['tub'])quantities[id]=0;}
  $('hours').disabled=$('package').checked;
  document.querySelectorAll('[data-change]').forEach(b=>{const [id,delta]=b.dataset.change.split(':');const field=$(id);b.disabled=field.disabled||(Number(delta)<0?Number(field.value)<=Number(field.min):Number(field.value)>=Number(field.max))});
  current=calculate(prices,state());
  Object.assign(quantities,current.quantities);
  const comparison=rentalRateComparison(prices,current);
  const dayLabel=current.seasonal&&current.weekend&&ctx.day>=1&&ctx.day<=4?'Праздничный день':(current.seasonal?'Праздничный сезон · ':'Обычный тариф · ')+(current.weekend?'Пт–Вс':'Пн–Чт');
  $('seasonBadge').textContent=dayLabel+(comparison.package?' · акция':' · '+money(comparison.current)+' / ч'+(current.morning?' (утренний тариф)':''));
  const rateNote=$('rateComparison');
  rateNote.classList.toggle('saving',comparison.savings>0);
  if(comparison.package){
    rateNote.textContent=comparison.savings>0?'Экономия по акции — '+money(comparison.savings)+' по сравнению с раздельной арендой бани и чана.':'';
  }else{
    const other=current.weekend?(current.seasonal?'Пн–Чт (кроме праздников)':'Пн–Чт'):(current.seasonal?'Пт–Вс и праздники':'Пт–Вс');
    const difference=money(Math.abs(comparison.savings));
    rateNote.textContent=comparison.savings>0?'Аренда выгоднее на '+difference+', чем в '+other+' ('+money(comparison.alternative)+' / ч).':comparison.savings<0?'В '+other+' аренда дешевле на '+difference+' ('+money(comparison.alternative)+' / ч).':'';
  }
  $('minHint').textContent='Минимальная аренда — '+current.minHours+' ч.';
  $('holidayOverrideLabel').hidden=!current.seasonal||ctx.hasCalendar||ctx.weekend&&!$('holidayOverride').checked;
  $('packageLabel').textContent='Акция · '+prices.regular.package.title.toLowerCase()+' за '+money(prices.regular.package.price);
  const discountNote=prices.discounts.birthday===prices.discounts.loyal?'Именинникам и постоянным клиентам — скидка '+prices.discounts.birthday+'%.':'Именинникам — скидка '+prices.discounts.birthday+'%, постоянным клиентам — '+prices.discounts.loyal+'%.';
  const morningInfo=current.seasonal?' Утренний тариф: −'+prices.holiday.morning.discount+'% если визит заканчивается не позднее '+String(prices.holiday.morning.until).padStart(2,'0')+':00.':'';
  $('discountHint').textContent=discountNote+' Скидку подтверждает администратор.'+(current.usePackage?' С акцией не суммируется.':morningInfo+(current.morning?' Именинникам на утреннем тарифе — дополнительно '+prices.holiday.morning.birthdayExtra+'%.':''));
  for(const [id,e] of serviceElements){const disabled=current.included.includes(id);e.amount.textContent=money(serviceUnitPrice(e.item,current.rateKey));e.output.value=disabled?'✓':quantities[id];e.minus.disabled=disabled||quantities[id]===0;e.plus.disabled=disabled||quantities[id]>=serviceQuantityLimit(id);e.row.classList.toggle('disabled',disabled);}
  $('summaryDate').textContent=dformat(current.date)+' · '+current.start+' · '+current.guests+' чел.';
  $('summaryLines').replaceChildren(...current.lines.map(line=>{const row=make('div',undefined,'summary-line'+(line.discount?' discount':''));row.append(make('span',line.name),make('b',(line.price<0?'−':'')+money(Math.abs(line.price))));return row}));
  $('total').textContent=money(current.total);
  $('mobileTotal').textContent=money(current.total);
  $('bookingMini').textContent=dformat(current.date)+' · '+current.start+' · '+current.guests+' чел. · '+current.hours+' ч · '+money(current.total);
}
const datePicker=typeof window.flatpickr==='function'?window.flatpickr($('date'),{
  locale:window.flatpickr.l10ns.ru,dateFormat:'Y-m-d',altInput:true,altFormat:'d.m.Y',
  ariaDateFormat:'l, j F Y',disableMobile:true,minDate:today(),defaultDate:today(),
  onOpen:()=>{syncBookingLimits();update()},
  onDayCreate:(_days,_date,_picker,dayElement)=>{
    const date=dayElement.dateObj;
    const iso=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
    const weekend=date.getDay()===0||date.getDay()===6;
    const holiday=prices.holiday.holidayDates?.includes(iso)&&(!weekend||iso.slice(5)>='01-01'&&iso.slice(5)<='01-08');
    if(weekend)dayElement.classList.add('is-weekend');
    if(holiday)dayElement.classList.add('is-holiday');
    if(weekend||holiday)dayElement.setAttribute('aria-label',dayElement.getAttribute('aria-label')+(holiday?', праздничный день':', выходной'));
  }
}):null;
if(datePicker?.altInput)datePicker.altInput.setAttribute('aria-label','Дата посещения');
if(datePicker){
  const legend=make('div',undefined,'calendar-legend');
  legend.append(make('span','Выходные','legend-weekend'),make('span','Праздники','legend-holiday'));
  datePicker.calendarContainer.append(legend);
}
const timeButton=$('timePickerButton');
const timePicker=typeof window.flatpickr==='function'?window.flatpickr($('start'),{
  locale:window.flatpickr.l10ns.ru,enableTime:true,noCalendar:true,time_24hr:true,dateFormat:'H:i',allowInput:true,
  disableMobile:true,clickOpens:false,ignoredFocusElements:[timeButton],minuteIncrement:1,defaultDate:'10:00',onChange:()=>{syncBookingLimits();update()},
  onOpen:()=>{syncBookingLimits();update();timeButton.setAttribute('aria-expanded','true')},
  onClose:()=>timeButton.setAttribute('aria-expanded','false')
}):null;
if(timePicker&&timeButton){
  timeButton.setAttribute('aria-expanded','false');
  timeButton.addEventListener('click',()=>timePicker.isOpen?timePicker.close():timePicker.open());
}
let appliedMinTime='';
function syncBookingLimits(){
  const localNow=Date.parse(bookingLocalNow(new Date(),bookingTimeZone).replace(' ','T')+'Z');
  const next=new Date(Math.floor(localNow/60000)*60000+60000).toISOString();
  const minDate=next.slice(0,10),earliestTime=next.slice(11,16);
  const dateField=$('date'),start=$('start'),previousDate=dateField.value;
  if(dateField.min!==minDate){
    dateField.min=minDate;
    if(datePicker)datePicker.set('minDate',minDate);
  }
  if(previousDate&&previousDate<minDate){
    if(datePicker)datePicker.setDate(minDate,false);else dateField.value=minDate;
  }
  const minTime=dateField.value===minDate?earliestTime:'00:00';
  if(timePicker&&minTime!==appliedMinTime){
    appliedMinTime=minTime;
    timePicker.set('minTime',minTime);
  }
  if(/^([01]\d|2[0-3]):[0-5]\d$/.test(start.value)&&start.value<minTime){
    if(timePicker)timePicker.setDate(minTime,false);else start.value=minTime;
  }
}
function reset(){
  const local=bookingLocalNow(new Date(),bookingTimeZone),day=local.slice(0,10);
  const minutes=Number(local.slice(11,13))*60+Number(local.slice(14,16));
  const [opensAt,closesAt='00:00']=(config.openingHours||'09:00–00:00').split('–');
  const toMinutes=time=>Number(time.slice(0,2))*60+Number(time.slice(3,5));
  const openingMinutes=toMinutes(opensAt),closingMinutes=toMinutes(closesAt)||1440;
  let startMinutes=Math.max(openingMinutes,(Math.floor(minutes/30)+1)*30),date=day;
  if(startMinutes+getContext(prices,day).tariff.minHours*60>closingMinutes){
    date=new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);
    startMinutes=openingMinutes;
  }
  const start=String(Math.floor(startMinutes/60)).padStart(2,'0')+':'+String(startMinutes%60).padStart(2,'0');
  $('date').min=day;if(datePicker){datePicker.set('minDate',day);datePicker.setDate(date,false)}else $('date').value=date;
  syncBookingLimits();
  if(timePicker)timePicker.setDate(start,false);else $('start').value=start;
  $('guests').value=4;$('hours').value=prices.regular.minHours;$('package').checked=$('holidayOverride').checked=false;
  Object.keys(quantities).forEach(k=>quantities[k]=0);update()
}
// A browser's native time picker follows its locale and may show AM/PM.
 // Use an explicit 24-hour field, including a numeric keyboard and automatic colon.
const startField=$('start');
startField.addEventListener('input',()=>{
  const raw=startField.value;
  let formatted;
  if(/^\d{1,2}:\d{0,2}$/.test(raw))formatted=raw;
  else{
    const digits=raw.replace(/\D/g,'').slice(0,4);
    formatted=digits.length>2?digits.slice(0,2)+':'+digits.slice(2):digits;
  }
  if(raw!==formatted)startField.value=formatted;
});
startField.addEventListener('change',()=>{
  const parts=startField.value.match(/^(\d{1,2}):(\d{1,2})$/);
  if(parts)startField.value=parts[1].padStart(2,'0')+':'+parts[2].padStart(2,'0');
  syncBookingLimits();
  update();
});
for(const id of ['guests','hours','package','holidayOverride'])$(id).addEventListener('change',update);
$('date').addEventListener('change',()=>{$('holidayOverride').checked=false;syncBookingLimits();update()});
document.querySelectorAll('[data-change]').forEach(b=>b.onclick=()=>{const [id,delta]=b.dataset.change.split(':');const e=$(id);e.value=Math.max(+e.min,Math.min(+e.max,+e.value+Number(delta)));update()});
$('reset').onclick=reset;
reset();
setInterval(()=>{
  if(document.hidden||!current)return;
  const lead=bookingLeadMinutes(current.date,current.start,new Date(),bookingTimeZone);
  if(lead<=0||(lead<300&&$('calcNotice').hidden)){syncBookingLimits();update()}
},30000);
function mobileBar(){const c=$('calculator').getBoundingClientRect(),s=$('summary').getBoundingClientRect();$('mobileTotalBar').hidden=!(innerWidth<=760&&c.top<innerHeight/2&&s.top>innerHeight-95&&c.bottom>0);}
addEventListener('scroll',mobileBar,{passive:true});addEventListener('resize',mobileBar);mobileBar();
const bookingForm=$('bookingForm');
const submitButton=bookingForm.querySelector('button[type=submit]');
const submissionNotice=make('p',undefined,'form-msg warning is-wide');
submissionNotice.id='bookingSubmissionNotice';
submissionNotice.setAttribute('role','status');
const captchaContainer=make('div');captchaContainer.id='bookingCaptcha';captchaContainer.hidden=true;
submitButton.before(submissionNotice,captchaContainer);
let submitting=false;
function syncBookingSubmission(){
  const submission=bookingSubmissionStatus(config);
  submitButton.disabled=submitting||!submission.open;
  if(submissionNotice.hidden===submission.open)return submission.open;
  submissionNotice.hidden=submission.open;
  submissionNotice.textContent=submission.message||'';
  return submission.open;
}
submissionNotice.hidden=true;
syncBookingSubmission();
setInterval(syncBookingSubmission,5000);
document.addEventListener('visibilitychange',syncBookingSubmission);
let captchaToken='',captchaWidget=null;
const captchaInit=(async()=>{
  const response=await fetch('/api/booking-config',{cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Не удалось загрузить настройки проверки. Обновите страницу.');
  const {captcha}=await response.json();
  if(!captcha.required)return false;
  if(!captcha.configured)throw Error('Проверка пока не настроена. Попробуйте позже.');
  captchaContainer.hidden=false;
  await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;
    const timeout=setTimeout(()=>reject(Error('Не удалось загрузить проверку. Обновите страницу.')),12000);
    script.onload=()=>{clearTimeout(timeout);resolve()};
    script.onerror=()=>{clearTimeout(timeout);reject(Error('Не удалось загрузить проверку. Обновите страницу.'))};
    document.head.append(script);
  });
  captchaWidget=window.turnstile.render(captchaContainer,{sitekey:captcha.siteKey,theme:'dark',size:'flexible',appearance:'interaction-only',action:'booking',
    callback:token=>{captchaToken=token},'expired-callback':()=>{captchaToken=''},'error-callback':()=>{captchaToken=''}});
  return true;
})().catch(error=>({error:error.message||'Не удалось загрузить проверку. Обновите страницу.'}));
bookingForm.addEventListener('submit',async function(event){
  event.preventDefault();
  if(!syncBookingSubmission()||submitting)return;
  update();const result=$('formResult'),button=submitButton,data=Object.fromEntries(new FormData(this));
  if(!current){result.replaceChildren(make('div',$('calcNotice').textContent||'Сначала укажите актуальную дату и время в калькуляторе.','form-msg error'));(datePicker?.altInput||$('date')).focus();return}
  if(data.phone.replace(/\D/g,'').length<7){result.replaceChildren(make('div','Проверьте номер телефона.','form-msg error'));this.elements.phone.focus();return}
  const buttonLabel=button.querySelector('.m-btn__label')||button;
  submitting=true;syncBookingSubmission();buttonLabel.textContent='Отправляем…';result.replaceChildren();let attempted=false;
  try{
    const captchaRequired=await captchaInit;
    if(captchaRequired?.error)throw Error(captchaRequired.error);
    if(captchaRequired&&!captchaToken)throw Error('Подождите завершения проверки или отметьте галочку.');
    attempted=true;
    const response=await fetch('/api/booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,booking:state(),captchaToken,priceVersion:prices.version})});
    const message=await response.json();
    if(!response.ok)throw new Error(message.error||'Не удалось отправить заявку');
    result.replaceChildren(make('div','Заявка отправлена! Администратор свяжется с вами по указанному телефону.','form-msg'));this.reset();
  }catch(error){result.replaceChildren(make('div',error.message||'Ошибка отправки. Попробуйте позже.','form-msg error'))}
  finally{if(attempted&&captchaWidget!==null){captchaToken='';try{window.turnstile.reset(captchaWidget)}catch{}}submitting=false;syncBookingSubmission();buttonLabel.textContent='Отправить заявку'}
});
