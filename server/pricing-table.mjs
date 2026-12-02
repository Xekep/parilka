const sheetDecoder=new TextDecoder('utf-8');
const sheetMaxBytes=4*1024*1024;
async function readSheetStream(stream,limit=sheetMaxBytes){
  const reader=stream.getReader(),chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('Price table is too large')}chunks.push(value)}}finally{reader.releaseLock()}
  const all=new Uint8Array(size);let at=0;for(const chunk of chunks){all.set(chunk,at);at+=chunk.length}return all;
}
function unescapeSheetXml(value){return value.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi,(_,hex,dec,name)=>hex||dec?String.fromCodePoint(parseInt(hex||dec,hex?16:10)):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[name.toLowerCase()])}
function sheetText(xml){return [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>unescapeSheetXml(m[1])).join('')}
async function xlsxRows(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
  let eocd=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(i)===0x06054b50){eocd=i;break}
  if(eocd<0)throw Error('Invalid XLSX archive');
  const entries=new Map();let pos=u32(eocd+16);const count=u16(eocd+10);
  if(count>1000)throw Error('Invalid XLSX archive');
  for(let i=0;i<count;i++){
    if(pos+46>bytes.length||u32(pos)!==0x02014b50)throw Error('Invalid XLSX directory');
    const nameLength=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32);
    const name=sheetDecoder.decode(bytes.subarray(pos+46,pos+46+nameLength));
    entries.set(name,{method:u16(pos+10),size:u32(pos+24),compressed:u32(pos+20),offset:u32(pos+42)});
    pos+=46+nameLength+extra+comment;
  }
  async function entry(name){
    const e=entries.get(name);if(!e)return '';
    if(e.size>sheetMaxBytes||e.offset+30>bytes.length||u32(e.offset)!==0x04034b50)throw Error('Invalid XLSX entry');
    const start=e.offset+30+u16(e.offset+26)+u16(e.offset+28),end=start+e.compressed;
    if(end>bytes.length)throw Error('Truncated XLSX entry');
    const data=bytes.subarray(start,end);
    if(e.method===0)return sheetDecoder.decode(data);
    if(e.method!==8)throw Error('Unsupported XLSX compression');
    const result=await readSheetStream(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')));
    return sheetDecoder.decode(result);
  }
  const shared=[...(await entry('xl/sharedStrings.xml')).matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m=>sheetText(m[1]));
  // The supplied price list is the first worksheet. Resolve workbook relationships
  // as well, for workbooks whose first worksheet has a different internal name.
  let sheetPath='xl/worksheets/sheet1.xml';
  const workbook=await entry('xl/workbook.xml'),relationships=await entry('xl/_rels/workbook.xml.rels');
  const id=workbook.match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  if(id){for(const rel of relationships.matchAll(/<Relationship\b([^>]*?)\/?\s*>/g)){
    if(rel[1].match(/\bId="([^"]+)"/)?.[1]!==id)continue;
    const target=rel[1].match(/\bTarget="([^"]+)"/)?.[1];
    if(target)sheetPath=target.startsWith('/')?target.slice(1):'xl/'+target;
  }}
  const xml=await entry(sheetPath);if(!xml)throw Error('No price worksheet');
  const rows=[];
  for(const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){
    const values=[];
    for(const cell of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
      const address=cell[1].match(/\br="([A-Z]+)\d+"/)?.[1];if(!address||!cell[2])continue;
      let column=0;for(const ch of address)column=column*26+ch.charCodeAt(0)-64;if(column>100)continue;
      const type=cell[1].match(/\bt="([^"]+)"/)?.[1];
      const raw=cell[2].match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1]??'';
      values[column-1]=type==='inlineStr'?sheetText(cell[2]):type==='s'?shared[Number(raw)]??'':unescapeSheetXml(raw);
    }
    rows.push(values);
    if(rows.length>1000)throw Error('Too many price rows');
  }
  return rows;
}
export function parsePriceCsv(text){
  text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],value='',quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){if(ch==='"'&&text[i+1]==='"'){value+='"';i++}else if(ch==='"')quoted=false;else value+=ch;continue}
    if(ch==='"'&&!value){quoted=true;continue}
    if(ch===','){row.push(value);value='';continue}
    if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(value);rows.push(row);row=[];value='';continue}
    value+=ch;
  }
  if(quoted)throw Error('Invalid CSV');if(value||row.length){row.push(value);rows.push(row)}return rows;
}
export async function priceTableRows(bytes){
  const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
  if(data.length>sheetMaxBytes)throw Error('Price table too large');
  return data[0]===80&&data[1]===75?xlsxRows(data):parsePriceCsv(sheetDecoder.decode(data));
}
export function googlePriceDownloadUrl(raw){
  const u=new URL(String(raw).trim());
  if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('Use a Google HTTPS sharing link');
  if(u.hostname==='docs.google.com'){
    const published=u.pathname.match(/^\/spreadsheets\/d\/e\/([A-Za-z0-9_-]+)\/pub(?:html)?\/?$/);
    const gid=u.searchParams.get('gid')||new URLSearchParams(u.hash.slice(1)).get('gid')||'0';if(!/^\d+$/.test(gid))throw Error('Invalid sheet gid');
    if(published)return 'https://docs.google.com/spreadsheets/d/e/'+published[1]+'/pub?output=csv&gid='+gid;
    const match=u.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]+)(?:\/[^/]*)?\/?$/);
    if(match)return 'https://docs.google.com/spreadsheets/d/'+match[1]+'/export?format='+ (u.searchParams.get('rtpof')==='true'?'xlsx':'csv&gid='+gid);
  }
  if(u.hostname==='drive.google.com'){
    const id=u.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]+)(?:\/[^/]*)?\/?$/)?.[1]||u.searchParams.get('id');
    if(id&&/^[A-Za-z0-9_-]+$/.test(id))return 'https://drive.google.com/uc?export=download&id='+id;
  }
  throw Error('Unsupported Google Drive or Sheets link');
}
export async function downloadPriceTable(raw,fetcher=fetch){
  const url=googlePriceDownloadUrl(raw);
  let response=await fetcher(url,{signal:AbortSignal.timeout(10000),redirect:'follow',cache:'no-store'});
  // Office files opened in Google Sheets sometimes reject CSV export while
  // offering the original XLSX. Preserve support for native Sheets CSV.
  if(!response.ok&&url.includes('/export?format=csv')){
    await response.body?.cancel().catch(()=>{});
    response=await fetcher(url.replace(/format=csv&gid=\d+$/,'format=xlsx'),{signal:AbortSignal.timeout(10000),redirect:'follow',cache:'no-store'});
  }
  if(!response.ok||!response.body)throw Error('Google price table is unavailable');
  return priceTableRows(await readSheetStream(response.body));
}
