import {withinMovie} from './edge-stream.mjs'
// A single rendered bitmap is shared by the full view and every subtitle crop.
export function compositor(root, video, signal, fail) {
  const viewport=root.querySelector('[data-viewport]'),crop=root.querySelector('[data-dual]');
  const mode=()=>root.querySelector('[data-view][aria-pressed=true]')?.dataset.view||'full';
  const held=overlay('paired-video',crop),source=overlay('original',crop);
  const heldCrop=overlay('paired-crop',crop.nextSibling),bands=overlay('crop',heldCrop.nextSibling);
  const buffers=[];
  let geometry,worker,frameWidth,frameHeight,inflight,pending,lastRendered;
  let epoch=0,serial=0,ready=false,delay=0;
  function position(layer,rect,parent){
    Object.assign(layer.style,{left:(rect.left-parent.left)+'px',top:(rect.top-parent.top)+'px',width:rect.width+'px',height:rect.height+'px'});
  }
  function overlay(name,before){
    const layer=document.createElement('canvas'); layer.dataset.overlay=name;
    layer.style.cssText='position:absolute;inset:auto;border-radius:0;box-shadow:none;pointer-events:none;max-width:none;max-height:none;display:none';
    viewport.insertBefore(layer,before); return layer;
  }
  function layout(){
    if(!video.videoWidth||!lastRendered)return;
    const m=mode(), vp=viewport.getBoundingClientRect(), v=video.getBoundingClientRect(), rail=crop.getBoundingClientRect();
    const w=video.videoWidth,h=video.videoHeight,scale=Math.min(v.width/w,v.height/h);
    const box={left:v.left+(v.width-w*scale)/2,top:v.top+(v.height-h*scale)/2,width:w*scale,height:h*scale};
    position(source,box,vp);position(bands,rail,vp);
    position(held,box,vp);position(heldCrop,rail,vp);
    const cut=['dual','left','right','sides'].includes(m)&&!crop.hidden;
    source.style.display=lastRendered&&m!=='dual'?'block':'none';
    bands.style.display=lastRendered&&cut?'block':'none';
    if(cut) bands.style.borderRadius=heldCrop.style.borderRadius=getComputedStyle(crop).borderRadius;
    held.style.display=lastRendered?.paired?source.style.display:'none';
    heldCrop.style.display=lastRendered?.paired?bands.style.display:'none';
    held.style.borderRadius=getComputedStyle(video).borderRadius;

    const regions=[];
    if(cut && crop.width && crop.height){
      const cw=crop.width,ch=crop.height;
      if(bands.width!==cw)bands.width=cw;
      if(bands.height!==ch)bands.height=ch;
      if(lastRendered?.paired){
        if(heldCrop.width!==cw)heldCrop.width=cw;
        if(heldCrop.height!==ch)heldCrop.height=ch;
      }
      const factor=+root.querySelector('[data-zoom]').value;
      const gap=Math.max(1,Math.round(2*cw/(m==='dual'?vp.width:crop.clientWidth)));
      // Same source rectangles as alpha.1, with conversion to the ASS backing store.
      const add=(x,y,a,b,X,Y,A,B)=>regions.push([x/w*source.width,y/h*source.height,a/w*source.width,b/h*source.height,X,Y,A,B]);
      if(m==='dual'){
        const sw=w/factor,x=(w-sw)/2,band=(ch-gap)/2,sh=Math.min(h/2,sw*band/cw);
        add(x,0,sw,sh,0,0,cw,band);add(x,h-sh,sw,sh,0,band+gap,cw,band);
      }else{
        const band=m==='sides'?(cw-gap)/2:cw,sh=Math.min(h/factor,w*ch/band),sw=sh*band/ch,y=(h-sh)/2;
        if(m!=='right')add(0,y,sw,sh,0,0,band,ch);
        if(m!=='left')add(w-sw,y,sw,sh,cw-band,0,band,ch);
      }
    }
    geometry={mode:m,regions};paintBands();
  }
  function paintBands(){
    if(!geometry?.regions.length||!lastRendered)return;
    const ctx=bands.getContext('2d');ctx.clearRect(0,0,bands.width,bands.height);
    for(const region of geometry.regions)ctx.drawImage(source,...region);
    if(lastRendered.paired){
      const bg=heldCrop.getContext('2d',{alpha:false});
      bg.fillStyle='#080811';bg.fillRect(0,0,heldCrop.width,heldCrop.height);
      for(const [x,y,w,h,...dest] of geometry.regions){
        const sx=held.width/source.width,sy=held.height/source.height;
        bg.drawImage(held,x*sx,y*sy,w*sx,h*sy,...dest);
      }
    }
  }
  function invalidate(keepPair=false){
    epoch++;pending=null;
    // Hold a confirmed pair during a frame step or an internal transition. Stale replies
    // cannot repaint either canvas, even when the old pair stays visible.
    if(keepPair&&lastRendered?.paired)return;
    lastRendered=null;held.style.display=heldCrop.style.display=source.style.display=bands.style.display='none';
  }
  function enqueue(pts,why='video',frame=null){
    if(video.seeking||!Number.isFinite(pts)||!ready||document.hidden)return;

    const mediaTime=pts;
    pts=withinMovie(mediaTime,Number(video.dataset.loopDuration));
    pending={mediaTime,serial:++serial,seconds:Math.round((pts-delay/1000)*1e6)/1e6,epoch,pts,why};
    // Two reusable staging surfaces bound the queue. Never reuse the in-flight
    // buffer for a new timestamp, even if a rendering request is coalesced.
    if(video.readyState>=2 && !video.seeking){
      const slot=inflight?.slot===0?1:0;
      const buffer=buffers[slot]??=document.createElement('canvas');
      if(buffer.width!==frameWidth)buffer.width=frameWidth;
      if(buffer.height!==frameHeight)buffer.height=frameHeight;
      buffer.getContext('2d',{alpha:false}).drawImage(frame??video,0,0,buffer.width,buffer.height);
      pending.slot=slot;pending.paired=true;
    }
    pump();
  }
  function pump(){
    if(inflight||!pending||!ready)return;
    inflight=pending;pending=null;
    worker.postMessage({kind:'draw',seconds:inflight.seconds,serial:inflight.serial});
  }
  function commit(reply){
    const job=inflight;
    inflight=null;
    if(!job||job.serial!==reply.serial||job.epoch!==epoch||video.seeking){
      reply.image.close();pump();return;
    }

    if(reply.image.width!==source.width||reply.image.height!==source.height){
      reply.image.close();worker.terminate();ready=false;fail('字幕位图尺寸不符');return;
    }
    const ctx=source.getContext('2d');ctx.globalCompositeOperation='copy';
    ctx.drawImage(reply.image,0,0);reply.image.close();
    if(job.paired){
      if(held.width!==frameWidth)held.width=frameWidth;
      if(held.height!==frameHeight)held.height=frameHeight;
      held.getContext('2d',{alpha:false}).drawImage(buffers[job.slot],0,0);
    }
    const first=!lastRendered||!!job.paired!==!!lastRendered.paired;
    lastRendered=job;
    source.dataset.mediaTime=String(job.mediaTime);
    source.dataset.pts=String(job.pts); source.dataset.time=String(job.seconds);
    if(first)layout();else paintBands();
    pump();
  }
  const observer=new MutationObserver(()=>{if(!video.seeking)layout()});
  const resize=new ResizeObserver(layout);
  for(const el of [crop,viewport,root.querySelector('[data-zoom]')])observer.observe(el,{attributes:true});
  for(const el of [video,crop,viewport])resize.observe(el);
  root.querySelector('[data-zoom]').addEventListener('input',layout,{signal});
  function reset() {
    ready=false;worker=null;inflight=null;invalidate();buffers.length=0;
    delete source.dataset.mediaTime;delete source.dataset.pts;delete source.dataset.time;
    for(const el of [held,heldCrop,source,bands])el.width=el.height=0;
  }
  signal.addEventListener('abort',()=>{
    observer.disconnect();resize.disconnect();reset();
    for(const el of [held,heldCrop,source,bands])el.remove();
  },{once:true});
  return {
    reset,enqueue,commit,invalidate,layout,
    // A retained picture is visible, but it cannot confirm a new seek. A
    // pending or in-flight draw for this epoch already has its video sample.
    get waiting(){return lastRendered?.epoch!==epoch && inflight?.epoch!==epoch && pending?.epoch!==epoch},
    get holding(){return !!lastRendered && lastRendered.epoch!==epoch},
    setDelay(value){delay=value;invalidate(true)},
    bind(instance,width,height){
      worker=instance;source.width=width;source.height=height;
      const k=Math.min(1,3840/Math.max(video.videoWidth,video.videoHeight),2160/Math.min(video.videoWidth,video.videoHeight));
      frameWidth=Math.round(video.videoWidth*k);frameHeight=Math.round(video.videoHeight*k);
      ready=true;
    }
  };
}
