export const MiB=1024*1024, MAX_FONT=64*MiB, MAX_TOTAL=256*MiB;
export function key(s){return s.trim().replace(/^@/,'').normalize('NFKC').replace(/\s+/g,' ').toLowerCase()}
function check(test,message='字体文件损坏或不支持'){if(!test)throw Error(message)}
const ascii=new TextDecoder('latin1'),utf16=new TextDecoder('utf-16be');
const word=(a,i,n=4)=>ascii.decode(a.subarray(i,i+n));

// Read the sfnt name table, not the filename. Support Unicode and Windows
// localized family, typographic family, full and PostScript names.
export function fontMeta(a){
  check(a.length>=12&&a.length<=MAX_FONT);
  const v=new DataView(a.buffer,a.byteOffset,a.byteLength);
  const u=i=>v.getUint16(i),d=i=>v.getUint32(i);
  const kind=word(a,0)==='OTTO'?'OTF':'TTF';
  check(kind==='OTF'||d(0)===65536||word(a,0)==='true','仅支持完整的 TTF 和 OTF 单字体');
  const len=u(4),tables=new Map();check(len>0&&len<=512&&12+len*16<=a.length);
  for(let j=0;j<len;j++){
    const p=12+j*16,offset=d(p+8),size=d(p+12);
    check(offset+size<=a.length);tables.set(word(a,p),{offset,size});
  }
  for(const tag of ['name','head','maxp','cmap'])check(tables.has(tag));
  check(['glyf','CFF ','CFF2'].some(tag=>tables.has(tag)));
  const {offset:b,size}=tables.get('name'),count=u(b+2),start=b+u(b+4);
  check(size>=6&&6+count*12<=size&&start>=b+6+count*12&&start<=b+size);
  const names=[];
  for(let j=0;j<count;j++){
    const p=b+6+j*12,platform=u(p),locale=u(p+4),id=u(p+6),n=u(p+8),off=start+u(p+10);
    if(![1,2,4,6,16,17,21].includes(id)||n>1024||!n||off+n>b+size)continue;
    const data=a.subarray(off,off+n);
    let name;
    if(platform===3||platform===0)name=utf16.decode(data);
    else if(platform===1&&u(p+2)===0)name=new TextDecoder('macintosh').decode(data);
    else continue;
    name=name.replace(/\u0000/g,'').trim();
    if(name&&!/[{},\\\x00-\x1f\ufffd]/.test(name))names.push({name,id,locale});
  }
  const pick=(ids)=>ids.map(id=>names.find(s=>s.id===id&&s.locale===1033)??names.find(s=>s.id===id)).find(Boolean)?.name;
  const family=pick([1,16,4,6]);check(family,'字体没有可用名称');
  const os=tables.get('OS/2');
  const aliases=[...new Set(names.filter(x=>![2,17].includes(x.id)).map(x=>x.name))];
  return {family,style:pick([2,17])||'',aliases,kind,weight:os?.size>=6?u(os.offset+4):400,size:a.length};
}
export async function identify(a){
  const meta=fontMeta(a);
  const hash=await crypto.subtle.digest('SHA-256',a);
  return {...meta,id:Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join(''),data:a};
}

// ASS attachments use a six-bit alphabet starting at ASCII 33, no padding.
export function decodeAttachment(encoded){
  const n=encoded.length;check(n>1&&n%4!==1&&n*3/4<=MAX_FONT,'ASS 内嵌字体大小异常');
  const result=new Uint8Array(Math.floor(n*3/4));
  let bit=0,acc=0,j=0;
  for(let i=0;i<n;i++){
    const c=encoded.charCodeAt(i)-33;check(c>=0&&c<64,'ASS 内嵌字体编码异常');
    acc=(acc<<6)|c;bit+=6;
    if(bit>=8){bit-=8;result[j++]=(acc>>bit)&255}
  }
  return result;
}
export function splitASS(text){
  let active=false,encoded=[],file='',total=0;
  const lines=[],embedded=[],warnings=[];
  function flush(){
    if(!file)return;
    try{
      const data=decodeAttachment(encoded.join(''));fontMeta(data);total+=data.length;
      check(total<=MAX_TOTAL&&embedded.length<128,'内嵌字体总量过大');
      embedded.push(data);
    }catch(e){warnings.push(file.slice(0,90)+' · '+e.message)}
    encoded=[];file='';
  }
  for(const line of text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/)){
    // An encoded line can itself begin with "[". Only recognize ASS headers.
    if(/^\s*\[(?:Script Info|V4\+* Styles|Events|Graphics|Fonts|Aegisub[^\]]*)\]\s*$/i.test(line)){
      flush();active=/^\s*\[Fonts\]/i.test(line);
    }
    if(!active)lines.push(line);
    else if(/^fontname\s*:/i.test(line)){flush();file=line.slice(line.indexOf(':')+1).trim()||'内嵌字体'}
    else if(file&&line.trim())encoded.push(line.trim());
  }
  flush();return {text:lines.join('\n'),embedded,warnings};
}

// Only rewrite font references in style records and override blocks. Keep
// positioning, comments, dialogue text, reset tags and the user's file intact.
export function mapASS(text,lookup){
  let section='',fontCol=1;
  const change=name=>{
    const trimmed=name.trim(),vertical=trimmed.startsWith('@');
    if(!trimmed)return name;
    const replacement=lookup(trimmed.replace(/^@/,''));
    return replacement?(vertical?'@':'')+replacement:name;
  };
  return text.replace(/[^\r\n]+/g,line=>{
    if(/^\s*\[.*\]\s*$/.test(line)){section=line.trim().toLowerCase();fontCol=1;return line}
    if(/^\[v4\+* styles\]$/.test(section)){
      if(/^\s*format\s*:/i.test(line))fontCol=line.slice(line.indexOf(':')+1).split(',').findIndex(x=>key(x)==='fontname');
      if(/^\s*style\s*:/i.test(line)&&fontCol>=0){
        const fields=line.split(',');if(fields[fontCol])fields[fontCol]=change(fields[fontCol]);return fields.join(',');
      }
    }
    if(section==='[events]'&&/^\s*dialogue\s*:/i.test(line)){
      return line.replace(/\{[^{}]*\}/g,tags=>tags.replace(/(\\fn)([^\\}\)]*)/gi,(_,tag,name)=>tag+change(name)));
    }
    return line;
  });
}
export function requested(text){
  const found=new Map();
  mapASS(text,name=>{if(!found.has(key(name)))found.set(key(name),name)});
  return [...found.values()];
}

const crcTable=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n;
});
function crc32(data){let n=-1;for(const v of data)n=crcTable[(n^v)&255]^(n>>>8);return (~n)>>>0}

// ZIP data is never written to paths. Check directory, bounds and CRC, and
// enforce the real output size while streaming even for a false size header.
export async function unzipFonts(data){
  const v=new DataView(data.buffer,data.byteOffset,data.byteLength);
  const u=i=>v.getUint16(i,true),d=i=>v.getUint32(i,true);
  let end=data.length-22;
  while(end>=Math.max(0,data.length-65557)&&(d(end)!==0x06054b50||end+22+u(end+20)!==data.length))end--;
  check(end>=Math.max(0,data.length-65557)&&!d(end+4)&&u(end+8)===u(end+10),'不支持分卷或损坏的 ZIP');
  const count=u(end+10);check(count<=2048,'ZIP 项目过多');
  let p=d(end+16),total=0;
  check(p+d(end+12)===end,'不支持 ZIP64 或异常目录');
  const entries=[];
  for(let i=0;i<count;i++){
    check(p+46<=end&&d(p)===0x02014b50,'ZIP 目录损坏');
    const flags=u(p+8),method=u(p+10),crc=d(p+16),compressed=d(p+20),size=d(p+24),n=u(p+28),local=d(p+42);
    const path=new TextDecoder().decode(data.subarray(p+46,p+46+n)).replaceAll('\\','/');
    p+=46+n+u(p+30)+u(p+32);check(p<=end,'ZIP 目录越界');
    if(!/\.(otf|ttf)$/i.test(path)||/(^|\/)(__MACOSX\/|\._)/.test(path))continue;
    check(!path.startsWith('/')&&!path.split('/').includes('..'),'ZIP 文件名异常');
    check(!(flags&1)&&[0,8].includes(method),'请使用未加密的普通 ZIP');
    total+=size;check(size>0&&size<=MAX_FONT&&total<=MAX_TOTAL&&entries.length<128,'字体包超限');
    check(local+30<=end&&d(local)===0x04034b50&&u(local+8)===method,'ZIP 文件头异常');
    const start=local+30+u(local+26)+u(local+28);
    check(start+compressed<=d(end+16),'ZIP 数据越界');
    entries.push({start,compressed,method,crc,size});
  }
  check(entries.length,'ZIP 内没有 TTF 或 OTF');
  const fonts=[];
  for(const e of entries){
    const raw=data.subarray(e.start,e.start+e.compressed);
    let buf;
    if(e.method===0){check(raw.length===e.size);buf=raw.slice()}
    else {
      const reader=new ReadableStream({start(c){c.enqueue(raw);c.close()}}).pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      buf=new Uint8Array(e.size);let pos=0;
      try{
        while(true){
          const {done,value}=await reader.read();if(done)break;
          check(pos+value.length<=e.size,'ZIP 解压超过声明大小');
          buf.set(value,pos);pos+=value.length;
        }
        check(pos===e.size,'ZIP 字体不完整');
      }finally{await reader.cancel().catch(()=>{})}
    }
    check(crc32(buf)===e.crc,'ZIP 字体校验失败');fonts.push(buf);
  }
  return fonts;
}
