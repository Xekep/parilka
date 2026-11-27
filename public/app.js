import {money,getContext,calculate} from './pricing.mjs';
const $=id=>document.getElementById(id);
const [config,prices]=await Promise.all([fetch('/config.json').then(r=>r.json()),fetch('/prices.json').then(r=>r.json())]);
document.title=config.name+' — '+(config.locationLabel||config.subtitle);
document.querySelector('meta[name="description"]').content=config.name+' — '+config.subtitle.toLowerCase()+', горячий чан и отдых на природе. '+config.address+'.';
document.querySelectorAll('[data-name]').forEach(el=>el.textContent=config.name);
document.querySelectorAll('[data-subtitle]').forEach(el=>el.textContent=config.subtitle);
document.querySelectorAll('[data-location]').forEach(el=>el.textContent=config.locationLabel||config.subtitle);
$('address').textContent=config.address;$('demoAddress').hidden=!config.demoAddress;
$('map').src=config.map.embedUrl;$('route').href=config.map.routeUrl;
if(config.phone){const a=document.createElement('a');a.href='tel:'+config.phone;a.textContent=config.phone;$('contactPhone').append(a);}
$('year').textContent=new Date().getFullYear();
$('heroPrice').textContent=money(Math.min(...prices.regular.weekday.map(t=>t.hourly)));
$('heroDuration').textContent='От '+Math.min(prices.regular.minHours,prices.holiday.minHours)+' ч';
$('birthdayDiscount').textContent='−'+prices.discounts.birthday+'%';
$('loyalDiscount').textContent='−'+prices.discounts.loyal+'%';
$('packageHint').textContent='Пн–чт · '+prices.regular.package.hours+' ч · до '+prices.regular.package.maxGuests+' гостей';
const menuButton=$('menuButton'),mobileNav=$('mobileNav');
function setMenu(open){mobileNav.hidden=!open;menuButton.setAttribute('aria-expanded',String(open));menuButton.setAttribute('aria-label',open?'Закрыть меню':'Открыть меню')}
menuButton.addEventListener('click',()=>setMenu(mobileNav.hidden));
mobileNav.addEventListener('click',e=>{if(e.target.closest('a'))setMenu(false)});
document.addEventListener('click',e=>{if(!mobileNav.hidden&&!e.target.closest('.header'))setMenu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!mobileNav.hidden){setMenu(false);menuButton.focus()}});
matchMedia('(min-width: 961px)').addEventListener('change',e=>{if(e.matches)setMenu(false)});

const gallery=Array.isArray(config.gallery)?config.gallery.filter(p=>p&&p.src&&p.title):[];
const dialog=$('lightbox'),thumbStrip=$('photoThumbnails'),stage=$('photoStage');
let largePhoto=$('largePhoto');
let photoIndex=0, opener=null,gesture=null,photoRevision=0;
const thumbs=[],cachedPhotos=new Map();
const photoUrl=photo=>new URL(photo.src,location.origin+'/').href;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const twoDigit=n=>String(n).padStart(2,'0');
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
  $('photoCaption').textContent=photo.title;
  $('photoCount').textContent=(photoIndex+1)+' / '+gallery.length;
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
  thumb.append(mini);thumb.addEventListener('click',()=>showPhoto(i));thumbStrip.append(thumb);thumbs.push(thumb);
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
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  showPhoto(e.key==='Home'?0:e.key==='End'?gallery.length-1:photoIndex+(e.key==='ArrowLeft'?-1:1));
});
stage.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0)return;
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY};
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointerup',e=>{
  if(!gesture||gesture.id!==e.pointerId)return;
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;gesture=null;
  if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.3)showPhoto(photoIndex+(dx<0?1:-1));
});
stage.addEventListener('pointercancel',()=>{gesture=null});

// Photographic first screen: manual, interruptible transitions, never autoplay.
const configuredHero=Array.isArray(config.heroSlides)?config.heroSlides.map(src=>gallery.find(photo=>photo.src===src)).filter(Boolean):[];
const heroSlides=configuredHero.length?configuredHero:gallery.slice(0,4);
const heroMedia=$('heroMedia'),heroControls=$('heroSlideControls');
let heroImage=$('heroImage'),heroIndex=0,heroWanted=0,heroRevision=0,heroGesture=null;
const heroThumbs=[];
function heroCaption(index){
  $('heroSlideCaption').textContent=heroSlides[index].title;
  $('heroSlideCount').textContent=twoDigit(index+1)+' / '+twoDigit(heroSlides.length);
  heroThumbs.forEach((thumb,i)=>thumb.setAttribute('aria-current',String(i===index)));
}
function warmHero(index){
  if(!heroSlides.length)return;
  const photo=heroSlides[(index+heroSlides.length)%heroSlides.length];
  const galleryIndex=gallery.indexOf(photo);
  if(galleryIndex>=0)preloadPhoto(galleryIndex);
}
async function changeHero(index,direction){
  if(heroSlides.length<2)return;
  const target=(index+heroSlides.length)%heroSlides.length,revision=++heroRevision;
  heroWanted=target;
  if(target===heroIndex)return;
  const photo=heroSlides[target],incoming=new Image();
  incoming.className='hero-slide';incoming.alt=photo.title;incoming.draggable=false;
  if(photo.width&&photo.height){incoming.width=photo.width;incoming.height=photo.height}
  incoming.src=photoUrl(photo);
  try{await incoming.decode()}catch{if(revision===heroRevision)heroWanted=heroIndex;return}
  if(revision!==heroRevision)return;
  const outgoing=heroImage;
  outgoing.removeAttribute('id');outgoing.setAttribute('aria-hidden','true');
  incoming.id='heroImage';heroImage=incoming;
  heroIndex=target;heroCaption(target);
  zoomReplace(heroMedia,outgoing,incoming,direction);
  warmHero(target-1);warmHero(target+1);
}
if(heroSlides.length){
  heroSlides.forEach((photo,index)=>{
    const thumb=document.createElement('button'),img=new Image();
    thumb.type='button';thumb.setAttribute('aria-label','Фото '+(index+1)+': '+photo.title);
    img.src=new URL(photo.thumb||photo.src,location.origin+'/').href;img.alt='';img.draggable=false;
    thumb.append(img);thumb.addEventListener('click',()=>changeHero(index,index>=heroWanted?1:-1));
    $('heroThumbnails').append(thumb);heroThumbs.push(thumb);
  });
  const first=heroSlides[0];heroImage.src=photoUrl(first);heroImage.alt=first.title;
  if(first.width&&first.height){heroImage.width=first.width;heroImage.height=first.height}
  heroCaption(0);heroControls.hidden=heroSlides.length<2;
  warmHero(1);warmHero(-1);
}
$('heroPrev').addEventListener('click',()=>changeHero(heroWanted-1,-1));
$('heroNext').addEventListener('click',()=>changeHero(heroWanted+1,1));
$('heroSlideshow').addEventListener('keydown',event=>{
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();const dir=event.key==='ArrowLeft'?-1:1;changeHero(heroWanted+dir,dir)}
});
heroMedia.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0)return;heroGesture={id:e.pointerId,x:e.clientX,y:e.clientY};heroMedia.setPointerCapture(e.pointerId);
});
heroMedia.addEventListener('pointerup',e=>{
  if(!heroGesture||heroGesture.id!==e.pointerId)return;
  const dx=e.clientX-heroGesture.x,dy=e.clientY-heroGesture.y;heroGesture=null;
  if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.3)changeHero(heroWanted+(dx<0?1:-1),dx<0?1:-1);
});
heroMedia.addEventListener('pointercancel',()=>{heroGesture=null});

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
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:config.timeZone||'Asia/Yekaterinburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function make(tag,text,classname){let e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(classname)e.className=classname;return e}
function renderTariff(type){
  const tariff=prices[type],holiday=type==='holiday';const el=$('tariffBody');el.replaceChildren();
  el.append(make('p',(holiday?dformat(tariff.from)+' — '+dformat(tariff.through):'Вне праздничного периода')+' · Минимум '+tariff.minHours+' часа. Стоимость за час аренды.','tariff-note'));
  const grid=make('div',undefined,'tariff-grid');
  for(const day of ['weekday','weekend']){
    let card=make('article',undefined,'price-card');
    card.append(make('h3',day==='weekday'?'Понедельник — четверг':'Пятница — воскресенье'+(holiday?' и праздники':'')));
    let prev=0;
    for(const t of tariff[day]){const row=make('div',undefined,'price-row');row.append(make('span',t.maxGuests===null?'От '+(prev+1)+' гостей':prev?'От '+(prev+1)+' до '+t.maxGuests+' гостей':'До '+t.maxGuests+' гостей'));const amount=make('strong',money(t.hourly)+' / ч');if(t.perGuest)amount.append(make('small','+ '+money(t.perGuest)+' за каждого гостя / ч'));row.append(amount);card.append(row);prev=t.maxGuests||prev}
    grid.append(card);
  }
  el.append(grid);
  let highlight=make('div',undefined,'tariff-highlight');let text=make('div');
  if(holiday){text.append(make('h3','Утренний тариф с '+tariff.morning.from+':00 до '+tariff.morning.until+':00'),make('p','Скидка '+tariff.morning.discount+'% на основную цену. Именинникам дополнительно '+tariff.morning.birthdayExtra+'%.'));highlight.append(text,make('strong','−'+tariff.morning.discount+'%'))}
  else{const offer=tariff.package;text.append(make('h3','Акция: '+offer.title),make('p','Пн–чт · '+offer.hours+' часа · до '+offer.maxGuests+' гостей'));highlight.append(text,make('strong',money(offer.price)))}
  el.append(highlight,make('p','Именинникам −'+prices.discounts.birthday+'% за '+prices.discounts.birthdayDays+' дней до и после дня рождения (по паспорту). Постоянным клиентам −'+prices.discounts.loyal+'%. Скидки и акции не суммируются, кроме доплаты скидки именинника к утреннему тарифу.','tariff-note'));
}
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
const tariffTabs=[...document.querySelectorAll('[data-tariff]')];
function selectTariff(button,focus=false){
  tariffTabs.forEach(t=>{t.setAttribute('aria-selected',String(t===button));t.tabIndex=t===button?0:-1});
  $('tariffBody').setAttribute('aria-labelledby',button.id);
  renderTariff(button.dataset.tariff);if(focus)button.focus();
}
tariffTabs.forEach((button,index)=>{
  button.addEventListener('click',()=>selectTariff(button));
  button.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?tariffTabs.length-1:(index+(e.key==='ArrowLeft'?-1:1)+tariffTabs.length)%tariffTabs.length;selectTariff(tariffTabs[next],true);
  });
});
renderTariff('regular');
const quantities={};const serviceElements=new Map();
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
    minus.onclick=()=>{quantities[item.id]=Math.max(0,quantities[item.id]-1);if(quantities[item.id]===0)clearDependants(item.id);update()};plus.onclick=()=>{quantities[item.id]=Math.min(100,quantities[item.id]+1);update()};
    counter.append(minus,output,plus);row.append(make('span',item.name),make('strong',money(item.price)),counter);detail.append(row);serviceElements.set(item.id,{row,output,minus,plus});
  }
  $('services').append(detail);
}
let current;
function state(){return {date:$('date').value,start:$('start').value,guests:+$('guests').value,hours:+$('hours').value,holidayOverride:$('holidayOverride').checked,package:$('package').checked,morning:$('morning').checked,discount:document.querySelector('[name=discount]:checked').value,quantities:{...quantities}}}
function update(){
  const date=$('date'),start=$('start');
  if(!date.value||!start.value||!date.checkValidity()||!start.checkValidity()){
    current=null;$('calcNotice').hidden=false;$('calcNotice').textContent='Выберите актуальную дату и время посещения.';
    $('summaryDate').textContent='Дата и время не указаны';$('summaryLines').replaceChildren();$('total').textContent='—';$('mobileTotal').textContent='—';$('bookingMini').textContent='Заполните дату и время в калькуляторе.';
    return;
  }
  $('calcNotice').hidden=true;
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
  $('seasonBadge').textContent=(current.seasonal?'Праздничный тариф · ':'Обычный тариф · ')+(current.weekend?'Пт–Вс / праздники':'Пн–чт');
  $('minHint').textContent='Минимальная аренда — '+current.minHours+' ч.';
  $('holidayOverrideLabel').hidden=!current.seasonal||ctx.weekend&&!$('holidayOverride').checked;
  $('packageLabel').textContent='Акция · '+prices.regular.package.title.toLowerCase()+' за '+money(prices.regular.package.price);
  $('morningRow').hidden=!current.morningEligible||current.choice==='loyal';
  $('discountHint').textContent=current.usePackage?'Скидки не применяются к акции «баня + чан».':current.morning?'Утренний тариф действует, если визит полностью укладывается в '+prices.holiday.morning.from+':00–'+prices.holiday.morning.until+':00. Имениннику ещё −'+prices.holiday.morning.birthdayExtra+' п.п. на аренду.':'Скидка применяется к аренде бани. Именинникам — '+prices.discounts.birthdayDays+' дней до и после по паспорту. Скидки и акции не суммируются.';
  for(const [id,e] of serviceElements){const disabled=current.included.includes(id);e.output.value=disabled?'✓':quantities[id];e.minus.disabled=disabled||quantities[id]===0;e.plus.disabled=disabled||quantities[id]===100;e.row.classList.toggle('disabled',disabled);}
  $('summaryDate').textContent=dformat(current.date)+' · '+current.start+' · '+current.guests+' чел.';
  $('summaryLines').replaceChildren(...current.lines.map(line=>{const row=make('div',undefined,'summary-line'+(line.discount?' discount':''));row.append(make('span',line.name),make('b',(line.price<0?'−':'')+money(Math.abs(line.price))));return row}));
  $('total').textContent=money(current.total);
  $('mobileTotal').textContent=money(current.total);
  $('bookingMini').textContent=dformat(current.date)+' · '+current.start+' · '+current.guests+' чел. · '+current.hours+' ч · '+money(current.total);
}
function reset(){const now=today();$('date').min=now;$('date').value=now;$('start').value='10:00';$('guests').value=4;$('hours').value=prices.regular.minHours;$('package').checked=$('holidayOverride').checked=false;$('morning').checked=true;document.querySelector('[name=discount][value=none]').checked=true;Object.keys(quantities).forEach(k=>quantities[k]=0);update()}
for(const id of ['date','start','guests','hours','package','holidayOverride','morning'])$(id).addEventListener('change',update);
$('date').addEventListener('change',()=>{$('holidayOverride').checked=false;update()});
document.querySelectorAll('[name=discount]').forEach(el=>el.addEventListener('change',update));
document.querySelectorAll('[data-change]').forEach(b=>b.onclick=()=>{const [id,delta]=b.dataset.change.split(':');const e=$(id);e.value=Math.max(+e.min,Math.min(+e.max,+e.value+Number(delta)));update()});
$('reset').onclick=reset;
reset();
function mobileBar(){const c=$('calculator').getBoundingClientRect(),s=$('summary').getBoundingClientRect();$('mobileTotalBar').hidden=!(innerWidth<=760&&c.top<innerHeight/2&&s.top>innerHeight-95&&c.bottom>0);}
addEventListener('scroll',mobileBar,{passive:true});addEventListener('resize',mobileBar);mobileBar();
$('bookingForm').addEventListener('submit',async function(event){
  event.preventDefault();update();const result=$('formResult'),button=this.querySelector('button[type=submit]'),data=Object.fromEntries(new FormData(this));
  if(!current){result.replaceChildren(make('div','Сначала укажите актуальную дату и время в калькуляторе.','form-msg error'));$('date').focus();return}
  if(data.phone.replace(/\D/g,'').length<7){result.replaceChildren(make('div','Проверьте номер телефона.','form-msg error'));this.elements.phone.focus();return}
  button.disabled=true;button.textContent='Отправляем…';result.replaceChildren();
  try{
    const response=await fetch('/api/booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,booking:state()})});
    const message=await response.json();
    if(!response.ok)throw new Error(message.error||'Не удалось отправить заявку');
    result.replaceChildren(make('div','Заявка отправлена! Администратор свяжется с вами по указанному телефону.','form-msg'));this.reset();
  }catch(error){result.replaceChildren(make('div',error.message||'Ошибка отправки. Попробуйте позже.','form-msg error'))}
  finally{button.disabled=false;button.textContent='Отправить заявку'}
});
