import {usage} from './ass-usage.mjs';
import {key,requested,mapASS,MiB,MAX_TOTAL} from './font-core.mjs';

const total=items=>items.reduce((n,f)=>n+f.size,0);
const size=n=>n<MiB?Math.ceil(n/1024)+' KiB':(n/MiB).toFixed(1)+' MiB';
const label=f=>[f.family,f.style,f.kind].filter(Boolean).join(' · ');
const el=(tag,text,cls)=>{const item=document.createElement(tag);if(text)item.textContent=text;if(cls)item.className=cls;return item};
const originName={builtin:'内置',cache:'缓存',session:'本次导入',embedded:'ASS 内嵌',mapped:'已替换',missing:'未匹配'};
const wrap=(font,origin)=>({...font,origin});
function readDB(){
  return new Promise((ok,bad)=>{
    const req=indexedDB.open('a5fx-player-fonts-v1',1);
    req.onupgradeneeded=()=>{req.result.createObjectStore('faces',{keyPath:'id'});req.result.createObjectStore('bytes')};
    req.onsuccess=()=>ok(req.result);req.onerror=()=>bad(req.error);req.onblocked=()=>bad(Error('缓存被其他页面占用'));
  });
}
function tx(db,mode,fn){
  return new Promise((ok,bad)=>{
    const t=db.transaction(['faces','bytes'],mode),store=t.objectStore('faces');
    const result=fn(store,t.objectStore('bytes'));
    t.oncomplete=()=>ok(result?.result);
    t.onabort=t.onerror=()=>bad(t.error||Error('缓存写入失败'));
  });
}
async function unpack(url,files,ass,signal){
  // WebKit file origins cannot reliably resolve a File inside a Blob worker.
  // Read bytes asynchronously at the picker and transfer ownership once.
  const sources=ass?[ass]:files;
  if(sources.length>128||total(sources)>(ass?128*MiB:MAX_TOTAL))throw Error('所选文件超限');
  const inputs=await Promise.all(sources.map(async f=>({name:f.name,size:f.size,buffer:await f.arrayBuffer()})));
  return new Promise((ok,bad)=>{
    signal.throwIfAborted();
    const w=new Worker(url,{name:'a5fx-fonts'});
    const abort=()=>{stop();bad(signal.reason)};
    const stop=()=>{clearTimeout(timer);w.terminate();signal.removeEventListener('abort',abort)};
    signal.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(()=>{stop();bad(Error('字体导入超时'))},60000);
    w.onmessage=({data})=>{stop();if(data.error)bad(Error(data.error));else ok(data)};
    w.onerror=e=>{stop();bad(Error(e.message||'字体读取失败'))};
    w.postMessage({files:inputs,ass:ass?inputs[0]:null},inputs.map(i=>i.buffer));
  });
}
export function manager(workerURL,builtin,reload,loadScript,$,signal){
  const library=new Map(),embedded=new Map(),mapping=new Map();
  let customRefs,cues,uses=new Map();
  let db=null,current='',customActive=false,required=[],revision=0,loading=false;
  const base={id:'default',family:'Liberation Sans',aliases:['Liberation Sans','LiberationSans'],style:'Regular',weight:400,kind:'TTF',origin:'builtin',data:builtin,size:builtin.length};
  const state=(text,error=false)=>{$('fontStatus').textContent=text;$('fontStatus').classList.toggle('bad',error)};
  const init=(async()=>{
    try{
      db=await readDB();
      if(signal.aborted){db.close();return}
      db.onversionchange=()=>db.close();
      signal.addEventListener('abort',()=>db?.close(),{once:true});
      for(const f of await tx(db,'readonly',s=>s.getAll()))library.set(f.id,wrap(f,'cache'));
      state('字体仅在本地使用。');
    }catch{db=null;state('此环境无法使用持久缓存，仍可临时加载字体。',true)}
  })();
  function pool(){
    const items=[...(customActive?embedded.values():[]),...[...library.values()].sort((a,b)=>Number(b.origin==='session')-Number(a.origin==='session')),base];
    const seen=new Set();
    return items.filter(f=>!seen.has(f.id)&&seen.add(f.id));
  }
  function resolve(){
    const list=pool();
    return required.map(name=>{
      const id=mapping.get(key(name)),user=id&&list.find(f=>f.id===id);
      const first=user||list.find(f=>f.aliases.some(a=>key(a)===key(name)));
      const group=first?list.filter(f=>key(f.family)===key(first.family)):[];
      const used=new Set();
      // Preserve all regular/bold/italic faces of a family. For duplicate faces
      // prefer the explicitly selected file, then the active attachment.
      const faces=first?[first,...group].filter(f=>{
        const k=f.weight+'|'+key(f.style);if(used.has(k))return false;used.add(k);return true;
      }):[];
      return {name,first,faces,usage:uses.get(key(name))||'unused',origin:user?'mapped':first?.origin||'missing'};
    });
  }
  function renderList(){
    const list=pool(),rows=resolve(),cache=[...library.values()].filter(f=>f.saved);
    const texts=rows.filter(r=>r.usage==='text');
    const missing=texts.filter(r=>!r.first).length;
    $('fontCount').textContent=texts.length?'文字字体 '+(texts.length-missing)+' / '+texts.length+' 已匹配':'无文字字体需求';
    $('fontCount').classList.toggle('bad',!!missing);
    $('fontNeeds').replaceChildren();$('fontLibrary').replaceChildren();
    for(const row of rows){
      const box=el('div',null,'fontRow');
      const title=el('div',null,'fontName');
      const needsFont=row.usage==='text';
      const hint=cues && !mapping.size && /[^\u0000-\u024f]/u.test(current)?'系统字体':needsFont?(row.first?'文字':'缺少文字字体'):row.usage==='drawing'?'纯矢量绘图':'仅声明或未使用';
      title.append(el('b',row.name),el('span',hint,!needsFont?'':row.first?'match':'bad'));
      const desc=row.first?originName[row.origin]+' · '+label(row.first):needsFont?'使用备用字体，可能缺字，请导入或替换。':
        row.usage==='drawing'?'仅绘制路径，无需补充此字体。':'未检测到实际文字。';
      title.append(el('small',hint==='系统字体'?'使用系统字体显示多语言字幕，可在右侧指定字体。':desc));
      const select=el('select');select.setAttribute('aria-label','替换 '+row.name);
      select.add(new Option('自动匹配',''));
      for(const f of list)select.add(new Option(label(f)+' · '+originName[f.origin],f.id));
      select.value=row.origin==='mapped'?row.first.id:'';
      select.onchange=()=>run(async()=>{
        if(select.value)mapping.set(key(row.name),select.value);else mapping.delete(key(row.name));
        state('替换仅应用于当前字幕。');await reload();
      });
      box.append(title,select);$('fontNeeds').append(box);
    }
    if(!rows.length)$('fontNeeds').append(el('p','当前没有字体请求。'));
    $('cacheStats').textContent=db?cache.length+' 个缓存 · '+size(total(cache)):'仅本次会话';
    $('remember').disabled=!db;$('clearCache').disabled=!cache.length;
    $('fontLibrary').append(el('p','内置 Liberation Sans · '+size(base.size)));
    for(const f of list.filter(f=>f!==base)){
      const line=el('div',null,'fontRow');
      const title=el('div',null,'fontName');
      title.append(el('b',label(f)),el('small',originName[f.origin]+' · '+size(f.size)+(f.origin==='session'&&f.saved?' · 已缓存':'')));
      line.append(title);
      if(f.origin!=='embedded'){
        const remove=el('button',f.saved?'删除缓存并移除':'移除');
        remove.onclick=()=>run(async()=>{
          if(f.saved)await tx(db,'readwrite',(s,b)=>{s.delete(f.id);b.delete(f.id)});
          library.delete(f.id);await reload();state('已移除 '+f.family);
        });
        const actions=el('div',null,'fontTools');
        if(!f.saved&&db){
          const save=el('button','缓存');
          save.onclick=()=>run(async()=>{await cacheBatch([f]);renderList();state('已缓存 '+f.family)});
          actions.append(save);
        }
        actions.append(remove);line.append(actions);
      }
      $('fontLibrary').append(line);
    }
    $('libraryInfo').textContent='查看字体库 · '+(list.length-1);
    revision++;
  }
  async function cacheBatch(faces){
    if(!db)throw Error('本次会话未启用缓存');
    const stored=new Map([...library].filter(([,v])=>v.saved));for(const f of faces)stored.set(f.id,f);
    if(total([...stored.values()])>MAX_TOTAL)throw Error('本地字体缓存最多 256 MiB，请先移除部分字体');
    await tx(db,'readwrite',(s,b)=>{
      for(const f of faces){
        const {data,...meta}=f;
        if(data)b.put(data,f.id);
        s.put({...meta,saved:true});
      }
    });
    for(const f of faces){f.saved=true;delete f.data}
  }
  function run(fn){return task(fn).catch(e=>state(e.message,true))}
  async function task(fn){
    if(loading)throw Error('正在处理字体，请稍后再试');
    loading=true;$('fontPanel').setAttribute('aria-busy','true');
    $('fontPanel').inert=true;$('ass').disabled=true;
    try{await init;signal.throwIfAborted();await fn()}
    finally{loading=false;$('fontPanel').inert=false;$('fontPanel').removeAttribute('aria-busy');$('ass').disabled=false}
  }
  $('clearCache').onclick=()=>run(async()=>{
    if(!confirm('清除所有本地字体缓存？当前使用的缓存字体也会移除。'))return;
    await tx(db,'readwrite',(s,b)=>{s.clear();b.clear()});
    for(const [k,v] of library)if(v.saved)library.delete(k);
    await reload();state('已清空字体缓存。');
  });
  function add(files,remember){
    return task(async()=>{
      state('正在检查字体与压缩包…');
      const {fonts}=await unpack(workerURL,files,null,signal);
      const staged=new Map(library);
      for(const f of fonts)staged.set(f.id,{...wrap(f,'session'),saved:!!library.get(f.id)?.saved});
      if(total([...staged.values()])>MAX_TOTAL||staged.size>256)throw Error('字体库超过 256 个或 256 MiB，请先移除部分字体');
      let error;
      const batch=fonts.map(f=>staged.get(f.id));
      if(remember&&db)try{await cacheBatch(batch)}catch(e){error=e}
      for(const f of batch)library.set(f.id,f);
      await reload();
      state('已读取 '+fonts.length+' 个不同字体。'+(error?'缓存失败，仅本次可用。'+error.message:''),!!error);
    });
  };
  function subtitle(f){
    return task(async()=>{
      state('正在读取字幕…');
      const {text,fonts,warnings,refs,cues:parsed}=await unpack(workerURL,null,f,signal);
      customRefs=refs;cues=parsed;
      embedded.clear();mapping.clear();
      for(const face of fonts)embedded.set(face.id,wrap(face,'embedded'));
      await loadScript(f.name,text);
      state(warnings.slice(0,2).join('；') || (embedded.size?'已读取 '+embedded.size+' 个内嵌字体。':'字幕已载入。'),!!warnings.length);
    });
  };
  async function prepare(text,isCustom){
    await init;
    if(current!==text||customActive!==isCustom)mapping.clear();
    if(current!==text||customActive!==isCustom){
      current=text;customActive=isCustom;required=requested(text);
      const refs=isCustom?customRefs:usage(text);
      uses=new Map(refs.drawingFonts.map(n=>[key(n),'drawing']));
      for(const n of refs.textFonts)uses.set(key(n),'text');
    }
    renderList();
    const rows=resolve(),faces=new Map(),names=new Map();
    for(const r of rows){
      for(const f of r.faces)faces.set(f.id,f);
      if(r.first&&(r.origin==='mapped'||key(r.first.family)!==key(r.name)))names.set(key(r.name),r.first.family);
    }
    if(isCustom && cues && !mapping.size && /[^\u0000-\u024f]/u.test(text)){
      return {subContent:text,fonts:[],cues};
    }
    if(![...faces.values()].some(f=>key(f.family)==='liberation sans'))faces.set(base.id,base);
    const fonts=await Promise.all([...faces.values()].map(async f=>f.data??await tx(db,'readonly',(_,b)=>b.get(f.id))));
    return {subContent:names.size?mapASS(text,n=>names.get(key(n))):text,fonts};
  }
  function summary(){
    return {revision,loading,persistent:!!db,cached:[...library.values()].filter(f=>f.saved).length,library:library.size,
      embedded:customActive?embedded.size:0,required:resolve().map(r=>({name:r.name,usage:r.usage,source:r.origin,family:r.first?.family,faces:r.faces.length})),
      faces:pool().map(f=>({family:f.family,id:f.id,kind:f.kind,origin:f.origin,style:f.style}))};
  }
  function reset(){
    embedded.clear();mapping.clear();required=[];current='';customActive=false;customRefs=null;cues=null;
    renderList();state('外挂字幕已移除。');
  }
  return {add,subtitle,prepare,summary,reset,init:init.then(renderList)};
}
