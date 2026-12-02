import {money} from '../public/pricing.mjs';

const escapeRich=value=>String(value).replace(/[\\`*_{}\[\]()#+\-.!|<>~=$&]/g,'\\$&');
const escapeV2=value=>String(value).replace(/[\\_\*\[\]()~`>#+\-=|{}.!]/g,'\\$&');
const escapeCode=value=>String(value).replace(/[\\`]/g,'\\$&');
const oneLine=value=>String(value).replace(/[\r\n\t]+/g,' ');

export function telegramRecipients(env,list=[]){
  const values=env.TELEGRAM_RECIPIENTS_JSON!=null&&env.TELEGRAM_RECIPIENTS_JSON!==''?JSON.parse(env.TELEGRAM_RECIPIENTS_JSON):list;
  if(!Array.isArray(values))throw Error('Expected recipient array');
  const ids=values.map(value=>{
    if(typeof value!=='string'&&!(typeof value==='number'&&Number.isSafeInteger(value)))throw Error('Invalid recipient');
    const id=String(value).trim();
    if(!/^-?[1-9]\d{0,15}$/.test(id)||!Number.isSafeInteger(Number(id)))throw Error('Invalid recipient');
    return id;
  });
  return [...new Set(ids)];
}

function bookingRows(result){
  const rows=[{service:result.usePackage?result.lines[0].name:'Аренда бани',quantity:result.hours+' ч',amount:result.lines[0].price}];
  const discount=result.lines.find(row=>row.discount);
  if(discount)rows.push({service:discount.name,quantity:'—',amount:discount.price});
  for(const item of result.selected)rows.push({service:item.name,quantity:String(item.quantity),amount:item.price});
  return rows;
}

export function createBookingMessages({result,siteConfig,phone,name,comment}){
  const rows=bookingRows(result);
  const heading='Новая заявка'+(siteConfig.name?' · '+siteConfig.name:' на баню');
  const date=result.date.split('-').reverse().join('.');
  const tariff=(result.seasonal?'Праздничный':'Обычный')+(result.weekend?' / выходной':' / будний');
  const copyPhone=phone.replace(/[^+\d]/g,'');
  const reply_markup={inline_keyboard:[[{text:'Скопировать телефон',copy_text:{text:copyPhone}}]]};
  const common=(escape,bold)=>[bold(heading),'',name?bold('Имя:')+' '+escape(oneLine(name)):null,bold('Телефон:')+' `'+escapeCode(copyPhone)+'`',bold('Дата:')+' '+escape(date),bold('Начало:')+' '+escape(result.start+' (местное время)'),bold('Гостей:')+' '+result.guests,bold('Длительность:')+' '+result.hours+' ч',bold('Тариф:')+' '+escape(tariff),''].filter(v=>v!==null);
  // Rich Markdown supports real tables in current Telegram. A plain MarkdownV2
  // code table is kept for older relays or Bot API versions.
  const details=common(escapeRich,s=>'**'+escapeRich(s)+'**');
  const rich=[details[0],details.slice(2,-1).join('  \n')];
  const richTable=['| Услуга | Кол-во | Сумма |','| :--- | ---: | ---: |',...rows.map(row=>'| '+escapeRich(oneLine(row.service))+' | '+escapeRich(row.quantity)+' | '+escapeRich(money(row.amount))+' |')].join('\n');
  rich.push('**Выбранные услуги**',richTable,'**Итого:** '+escapeRich(money(result.total)),'**Комментарий заказчика:**',escapeRich(comment||'—'));
  const width=24,qtyWidth=4,amountWidth=12;
  const line=(a,b,c)=>a.padEnd(width)+' '+b.padStart(qtyWidth)+' '+c.padStart(amountWidth);
  const table=[line('Услуга','Кол.','Сумма ₽'),'-'.repeat(width+qtyWidth+amountWidth+2)];
  for(const row of rows){
    const words=oneLine(row.service).split(/\s+/);let current='',parts=[];
    for(const word of words){if(current&&current.length+word.length+1>width){parts.push(current);current=word}else current+=(current?' ':'')+word}
    if(current)parts.push(current);
    const amount=money(row.amount).replace(/ ₽$/,'');
    parts.forEach((part,i)=>table.push(line(part,i===0?row.quantity:'',i===0?amount:'')));
  }
  const plain=common(escapeV2,s=>'*'+escapeV2(s)+'*');
  plain.push('*Выбранные услуги*','```\n'+escapeCode(table.join('\n'))+'\n```','*Итого:* '+escapeV2(money(result.total)),'','*Комментарий заказчика:*',escapeV2(comment||'—'));
  return {rich:{rich_message:{markdown:rich.join('\n\n'),skip_entity_detection:true},reply_markup},plain:{text:plain.join('\n'),parse_mode:'MarkdownV2',reply_markup,link_preview_options:{is_disabled:true}}};
}
