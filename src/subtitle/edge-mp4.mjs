// Narrow local MP4 fast path. Read the sample tables once, then only read
// the compressed bytes for the segment being appended. No codecs run here.
const ascii=new TextEncoder();
const check=x=>{if(!x)throw Error('连续缓冲不支持此 MP4 时间表或轨道布局')};
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const uint=(b,i)=>view(b).getUint32(i);
const four=(b,i)=>String.fromCharCode(...b.subarray(i,i+4));
function words(...v){
 const a=new Uint8Array(4*v.length),d=view(a);
 v.forEach((x,i)=>d.setUint32(i*4,x));return a;
}
function cat(...parts){
 const out=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));
 let p=0;for(const x of parts){out.set(x,p);p+=x.length}return out;
}
const box=(name,...parts)=>cat(words(8+parts.reduce((n,x)=>n+x.length,0)),ascii.encode(name),...parts);
function* blocks(b,key){
 for(let i=0;i<b.length;){
   const n=uint(b,i);check(n>=8&&n<=b.length-i);
   if(four(b,i+4)===key)yield b.subarray(i+8,i+n);
   i+=n;
 }
}
const one=(b,key)=>blocks(b,key).next().value;
const child=(b,key)=>{const x=one(b,key);check(x);return x};
function table(base,k,width){
 const b=child(base,k),n=uint(b,4);
 check(!b[0]&&b.length===8+width*n&&n<=150000);
 return Array.from({length:n},(_,i)=>b.subarray(8+i*width,8+(i+1)*width));
}
function track(trak,mdat){
 const md=child(trak,'mdia'),handler=child(md,'hdlr'),kind=four(handler,8);
 const video=kind==='vide';check(video||kind==='soun');
 const mdhd=child(md,'mdhd').slice(),tkhd=child(trak,'tkhd').slice();
 check(!mdhd[0]&&!tkhd[0]);
 const scale=uint(mdhd,12),id=uint(tkhd,12);
 check(scale&&id);view(mdhd).setUint32(16,0);view(tkhd).setUint32(20,0);
 const edit=one(trak,'edts');
 let trim=0;
 if(edit){
   const el=child(edit,'elst');
   check(!el[0]&&uint(el,4)===1&&uint(el,16)===65536);
   trim=uint(el,12);
 }
 const minf=child(md,'minf'),st=child(minf,'stbl'),desc=child(st,'stsd');
 check(uint(desc,4)===1&&four(desc,12)===(video?'avc1':'mp4a'));
 let codec='mp4a.40.2';
 if(video){
   const avcc=child(desc.subarray(8+86),'avcC');
   check(avcc[0]===1&&avcc.length>5);
   codec='avc1.'+[...avcc.slice(1,4)].map(v=>v.toString(16).padStart(2,'0')).join('');
 }else check(trim===0&&scale===48000);
 const sizes=child(st,'stsz'),count=uint(sizes,8);
 check(!uint(sizes,4)&&count>0&&count<=150000&&sizes.length===12+count*4);
 const times=table(st,'stts',8);
 check(times.length===1&&uint(times[0],0)===count);
 const step=uint(times[0],4),duration=count*step;
 check(step>0&&duration<=0xffffffff);
 if(!video)check(step===1024);
 const keys=one(st,'stss')?new Set(table(st,'stss',4).map(b=>uint(b,0)-1)):null;
 if(video)check(keys?.has(0));
 const chunks=table(st,'stco',4),map=table(st,'stsc',12);
 check(map.length&&uint(map[0],0)===1);
 const samples=[];
 for(let i=0,k=0;i<chunks.length;i++){
   if(k+1<map.length&&uint(map[k+1],0)===i+1)k++;
   const n=uint(map[k],4);check(n&&uint(map[k],8)===1&&samples.length+n<=count);
   let pos=uint(chunks[i],0);
   for(let j=0;j<n;j++){
     const index=samples.length,size=uint(sizes,12+index*4);
     check(size&&pos>=mdat.start&&pos+size<=mdat.end);
     samples.push({pos,size,offset:-trim,key:!keys||keys.has(index)});pos+=size;
   }
 }
 check(samples.length===count);
 if(one(st,'ctts')){
   const entries=table(st,'ctts',8);let index=0;
   for(const e of entries){
     const n=uint(e,0);check(n+index<=count);
     for(let j=0;j<n;j++)samples[index++].offset+=uint(e,4);
   }
   check(index===count);
 }
 const seen=new Uint8Array(count);
 samples.forEach(({offset},i)=>{
   const frame=i+offset/step;
   check(Number.isInteger(frame)&&frame>=0&&frame<count&&!seen[frame]);seen[frame]=1;
 });
 const empty=k=>box(k,words(0,0));
 const head=video?'vmhd':'smhd';
 const init=box('trak',box('tkhd',tkhd),box('mdia',box('mdhd',mdhd),box('hdlr',handler),
   box('minf',box(head,child(minf,head)),box('dinf',child(minf,'dinf')),
     box('stbl',box('stsd',desc),empty('stts'),empty('stsc'),box('stsz',words(0,0,0)),empty('stco')))));
 return {video,codec,step,id,scale,samples,duration,init};
}
// AAC-LC decodes in complete 1024-sample packets. Advertising a shorter
// final packet still plays the padding on WebKit. Quantize each absolute
// boundary independently so rounding error can never accumulate.
export function packetBoundary(round,ticks,step){
 return Math.round(round*ticks/step)*step;
}
function traf(t,run,round,offset){
 const base=t.video?round*t.duration:packetBoundary(round,t.duration,t.step);
 const start=base+run.first*t.step;
 check(Number.isSafeInteger(start)&&start>=0);
 const row=new Uint8Array(16*run.list.length),d=view(row);
 run.list.forEach((s,i)=>{
   const p=i*16;
   d.setUint32(p,t.step);
   d.setUint32(p+4,s.size);d.setUint32(p+8,s.key?0x02000000:0x01010000);
   d.setInt32(p+12,s.offset);
 });
 return box('traf',box('tfhd',words(0x20000,t.id)),box('tfdt',words(0x01000000,Math.floor(start/2**32),start)),
   box('trun',words(0x01000f01,run.list.length,offset),row));
}
export async function segmentIndex(file){
 const bytes=async(i,n)=>new Uint8Array(await file.slice(i,i+n).arrayBuffer());
 let moov,mdat;
 for(let i=0,n=0,count=0;i<file.size;i+=n){
   check(++count<=128);
   const b=await bytes(i,16);n=uint(b,0);
   const header=n===1?16:8;
   if(header===16)n=Number(view(b).getBigUint64(8));
   check(n>=header&&i+n<=file.size);
   const type=four(b,4);
   if(type==='moov'){check(!moov&&n<=12*1024*1024);moov=await bytes(i+header,n-header)}
   if(type==='mdat'){check(!mdat);mdat={start:i+header,end:i+n}}
 }
 check(mdat&&moov&&!one(moov,'mvex'));
 const tracks=[...blocks(moov,'trak')];check(tracks.length===2);
 const ts=tracks.map(t=>track(t,mdat)).sort((a,b)=>Number(b.video)-Number(a.video));
 const [v,a]=ts,duration=v.duration/v.scale;
 check(v.video&&!a.video&&v.id!==a.id&&duration>=5&&duration<1800);
 const exact=duration*a.scale;
 check(Math.abs(exact-Math.round(exact))<1e-5&&a.duration>=Math.round(exact)&&a.duration-exact<5*a.step);
 a.duration=Math.round(exact);
 const mv=child(moov,'mvhd').slice();check(!mv[0]);view(mv).setUint32(16,0);
 const init=cat(box('ftyp',ascii.encode('iso6'),words(1),ascii.encode('iso6isommp41')),
   box('moov',box('mvhd',mv),...ts.map(t=>t.init),box('mvex',...ts.map(t=>box('trex',words(0,t.id,1,0,0,0))))));
 const mime='video/mp4; codecs="'+v.codec+', '+a.codec+'"';
 const ends=[0];
 for(let i=1;i<v.samples.length;i++)if(v.samples[i].key&&(i-ends.at(-1))*v.step>=v.scale*.8)ends.push(i);
 if(ends.length>1&&(v.samples.length-ends.at(-1))*v.step/v.scale<.1)ends.pop();
 ends.push(v.samples.length);
 const chunks=ends.slice(1).map((end,k)=>{
   const start=ends[k],begin=start*v.step/v.scale,until=end*v.step/v.scale;
   const runs=ts.map(t=>{
     const first=Math.ceil(begin*t.scale/t.step-1e-7),last=Math.ceil(until*t.scale/t.step-1e-7);
     const list=t.samples.slice(first,last);check(list.length&&list[0].key);
     return {first,list,length:list.reduce((n,s)=>n+s.size,0)};
   });
   let left=Infinity,right=0;
   for(const run of runs)for(const s of run.list){left=Math.min(left,s.pos);right=Math.max(right,s.pos+s.size)}
   check(until-begin<10&&right-left<=32*1024*1024&&runs[0].length+runs[1].length<=32*1024*1024);
   return {begin,until,runs,left,right};
 });
 async function fragment(round,k){
   const {runs:original,left,right}=chunks[k];
   let runs=original;
   if(k===chunks.length-1){
     const total=(packetBoundary(round+1,a.duration,a.step)-packetBoundary(round,a.duration,a.step))/a.step;
     const audio=original[1],n=total-audio.first;
     check(n>0&&n<=audio.list.length);
     if(n<audio.list.length){
       const list=audio.list.slice(0,n);
       runs=[original[0],{first:audio.first,list,length:list.reduce((sum,s)=>sum+s.size,0)}];
     }
   }
   const src=await bytes(left,right-left);
   check(src.length===right-left);
   const header=base=>box('moof',box('mfhd',words(0,1+round*chunks.length+k)),
     traf(v,runs[0],round,base),traf(a,runs[1],round,base+runs[0].length));
   const offset=header(0).length+8;
   const data=new Uint8Array(offset+runs[0].length+runs[1].length);
   data.set(header(offset));data.set(words(data.length-offset+8),offset-8);data.set(ascii.encode('mdat'),offset-4);
   let j=offset;
   for(const run of runs)for(const s of run.list){data.set(src.subarray(s.pos-left,s.pos-left+s.size),j);j+=s.size}
   return data;
 }
 return {duration,init,mime,fragment,starts:chunks.map(c=>c.begin),frames:v.samples.length,packetSeconds:a.step/a.scale};
}
