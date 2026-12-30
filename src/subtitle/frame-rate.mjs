// Inspect only the movie metadata. Do not read or decode the media payload.
const type=(v,i)=>String.fromCharCode(...new Uint8Array(v.buffer,v.byteOffset+i,4));
function box(v,i,limit){
  if(i+8>limit)throw Error('short header');
  let size=v.getUint32(i),header=8;
  if(size===1){size=Number(v.getBigUint64(i+8));header=16}
  else if(!size)size=limit-i;
  if(size<header||size>limit-i)throw Error('invalid box');
  return {name:type(v,i+4),size,header};
}
function* children(v,name){
  for(let i=0;i<v.byteLength;){
    const b=box(v,i,v.byteLength);
    if(b.name===name)yield new DataView(v.buffer,v.byteOffset+i+b.header,b.size-b.header);
    i+=b.size;
  }
}
function first(v,name){return children(v,name).next().value}
function rational(n,d){
  let a=n,b=d;
  while(b)[a,b]=[b,a%b];
  return {num:n/a,den:d/a};
}
export async function movieRate(file){
  const slice=async(i,n)=>new DataView(await file.slice(i,i+n).arrayBuffer());
  try{
    for(let p=0,i=0;p<file.size&&i<256;i++){
      const b=box(await slice(p,16),0,file.size-p);
      if(b.name==='moov'){
        if(b.size>32*1024*1024)return null;
        const moov=await slice(p+b.header,b.size-b.header);
        if(first(moov,'mvex'))return null;
        for(const tr of children(moov,'trak')){
          const md=first(tr,'mdia');
          if(!md||type(first(md,'hdlr'),8)!=='vide')continue;
          const header=first(md,'mdhd');
          const scale=header.getUint32(header.getUint8(0)===1?20:12);
          const table=first(first(md,'minf'),'stbl');
          const stts=first(table,'stts');
          const ct=first(table,'ctts');
          const edits=first(tr,'edts'),elst=edits&&first(edits,'elst');
          let start=0;
          if(elst){
            if(elst.getUint32(4)!==1||elst.getUint8(0)>1)return null;
            const wide=elst.getUint8(0)===1;
            start=wide?Number(elst.getBigInt64(16)):elst.getInt32(12);
            if(start<0||!Number.isSafeInteger(start)||elst.getUint32(wide?24:16)!==65536)return null;
          }
          if(!scale||!stts||stts.getUint8(0)!==0||ct&&ct.getUint8(0)>1)return null;
          const entries=stts.getUint32(4);
          if(!entries||entries*8+8>stts.byteLength)return null;
          const delta=stts.getUint32(12);
          const offsets=ct?.getUint32(4)??0;
          if(ct&&(!offsets||offsets*8+8>ct.byteLength))return null;
          let count=0,uniform=true;
          for(let i=0;i<entries;i++){
            const n=stts.getUint32(8+8*i),d=stts.getUint32(12+8*i);
            if(!n||!d)return null;
            count+=n;uniform&&=d===delta;
          }
          const sizes=first(table,'stsz');
          if(count<2||sizes&&sizes.getUint32(8)!==count)return null;
          const offset=i=>ct.getUint8(0)?ct.getInt32(12+i*8):ct.getUint32(12+i*8);
          let covered=0,minOffset=Infinity;
          for(let i=0;i<offsets;i++){
            const n=ct.getUint32(8+i*8),d=offset(i);
            if(!n)return null;
            minOffset=Math.min(minOffset,covered*delta+d);
            uniform&&=(d-start)%delta===0;covered+=n;
          }
          if(ct&&covered!==count)return null;
          if(uniform&&(ct?minOffset===start:!start)){
            if(scale/delta<1||scale/delta>240)return null;
            return rational(scale,delta);
          }
          // Expand decoding times only when necessary. Composition offsets
          // reorder B frames. The final item is an exclusive end sentinel.
          if(count>500000)return null;
          const times=new Float64Array(count+1);
          let end=0,k=0;
          for(let i=0;i<entries;i++){
            const n=stts.getUint32(8+8*i),d=stts.getUint32(12+8*i);
            for(let j=0;j<n;j++){times[k++]=end-start;end+=d}
          }
          k=0;
          for(let i=0;i<offsets;i++){
            const n=ct.getUint32(8+i*8),d=offset(i);
            for(let j=0;j<n;j++)times[k++]+=d;
          }
          times.subarray(0,count).sort();
          times[count]=end;
          if(times[0]!==0)return null;
          let shortest=Infinity,longest=0;
          for(let i=0;i<count;i++){
            const dt=times[i+1]-times[i];
            if(dt<=0)return null;
            shortest=Math.min(shortest,dt);longest=Math.max(longest,dt);
            times[i]/=scale;
          }
          times[count]/=scale;
          return {vfr:true,count,times,minMs:shortest*1000/scale,maxMs:longest*1000/scale};
        }
        return null;
      }
      p+=b.size;
    }
  }catch{ /* Non-MP4 or unsupported timing: allow explicit rate selection. */ }
  return null;
}
export function frameAt(seconds,r){
  if(!r.vfr)return Math.floor(seconds*r.num/r.den+.0001);
  // Browser mediaTime is often rounded to microseconds.
  let low=0,high=r.count;
  while(low+1<high){
    const mid=(low+high)>>>1;
    if(r.times[mid]<=seconds+1e-6)low=mid;else high=mid;
  }
  return low;
}
export function frameTime(n,r,within=.45){
  if(!r.vfr)return (n+within)*r.den/r.num;
  const i=Math.max(0,Math.min(n,r.count-1));
  return r.times[i]+within*(r.times[i+1]-r.times[i]);
}
export const rateLabel=r=>r.vfr?'VFR · '+r.count+' 帧':(r.num/r.den).toFixed(3).replace(/\.?0+$/,'');
