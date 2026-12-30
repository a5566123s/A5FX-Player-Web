import {srtToASS} from './srt.mjs';
import {usage} from './ass-usage.mjs';
import {MiB,MAX_FONT,MAX_TOTAL,identify,splitASS,unzipFonts} from './font-core.mjs';

self.onmessage=async({data:{files,ass}})=>{
  try{
    const fonts=new Map(),warnings=[];
    let total=0,count=0,text,cues;
    async function add(a){
      total+=a.length;
      if(total>MAX_TOTAL||++count>128)throw Error('每批最多导入 128 个字体，共 256 MiB');
      const f=await identify(a);fonts.set(f.id,f);
    }
    if(ass){
      if(ass.size>128*MiB)throw Error('字幕文件超过 128 MiB');
      let raw=new TextDecoder('utf-8',{fatal:true}).decode(ass.buffer);
      if(/\.srt$/i.test(ass.name)){
        cues=[];
        raw=srtToASS(raw,cues);
      }
      if(!/^\s*\[Events\]/im.test(raw))throw Error('找不到 ASS 事件段，请选择 UTF-8 字幕文件');
      const clean=splitASS(raw);
      text=clean.text;warnings.push(...clean.warnings);
      for(const a of clean.embedded)await add(a);
    }else{
      if(files.length>128||files.reduce((n,f)=>n+f.size,0)>MAX_TOTAL)throw Error('选择的文件总量过大');
      for(const file of files){
        const zip=/\.zip$/i.test(file.name);
        if(file.size>(zip?MAX_TOTAL:MAX_FONT))throw Error('文件过大 · '+file.name);
        const a=new Uint8Array(file.buffer);
        for(const data of zip?await unzipFonts(a):[a])await add(data);
      }
    }
    const records=[...fonts.values()];
    postMessage({fonts:records,warnings,text,cues,refs:ass?usage(text):null},records.map(f=>f.data.buffer));
  }catch(e){postMessage({error:e.message})}
};
