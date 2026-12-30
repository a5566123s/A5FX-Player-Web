import {segmentIndex} from './edge-mp4.mjs';

// The media element sees one increasing timeline. ASS uses the presentation
// timestamp within the current movie, including its original B-frame order.
export function withinMovie(t,duration){
 if(!duration||t==null)return t;
 return Math.max(0,t-Math.floor((t+1e-6)/duration)*duration);
}
export function continuous(file,signal,onError){
 const Source=window.MediaSource||window.ManagedMediaSource;
 if(!Source)return null;
 let media;
 try{media=new Source()}catch{return null}
 const managed=Source===window.ManagedMediaSource;
 const stats={managed,appends:0,removed:0,peakBytes:0,errors:0,reads:0};
 let video,objectURL,remoteDisabled,sb,index,busy=false,stopped=false,timer,loaded=false,watchdog;
 const ready=segmentIndex(file).then(value=>({value}),error=>({error}));
 const opts={signal};
 function fail(err){
   if(signal.aborted||stopped)return;
   stats.errors++;stopped=true;clearInterval(timer);clearTimeout(watchdog);
   onError(String(err?.message||err));
 }
 function write(data){
   stats.peakBytes=Math.max(stats.peakBytes,data.byteLength);
   sb.appendBuffer(data);stats.appends++;
 }
 async function fill(){
   if(stopped||signal.aborted||!sb||sb.updating||busy||media.readyState!=='open'||!video)return;
   if(managed&&!media.streaming)return;
   try{
     if(!loaded){write(index.init);loaded=true;return}
     const now=video.currentTime,d=index.duration,ranges=sb.buffered;
     // Only extend at the boundary, never seek or reload the element.
     if(!Number.isFinite(media.duration)||media.duration<now+8)media.duration=(Math.floor(now/d)+2)*d;
     let end=now,earliest=Infinity,latest=0;
     for(let i=0;i<ranges.length;i++){
       const a=ranges.start(i),b=ranges.end(i);
       earliest=Math.min(earliest,a);latest=Math.max(latest,b);
       if(a<=now+.025&&now<b)end=b;
     }
     if(earliest<now-10){stats.removed++;sb.remove(0,now-5);return}
     if(latest>now+20){stats.removed++;sb.remove(now+12,media.duration);return}
     if(end>now+5)return;
     // Buffered audio and video may end a fraction of an AAC packet apart.
     // Choose the next sync sample from the original index.
     const boundary=end===now?end:end+index.packetSeconds*1.5;
     const round=Math.floor(boundary/d),local=boundary-round*d;
     const k=index.starts.findLastIndex(s=>s<=local);
     const key=round+':'+k;
     if(key===stats.last&&Math.abs(end-stats.end)<.001)throw Error('连续缓冲没有前进');
     stats.last=key;stats.end=end;stats.reads++;
     busy=true;
     const bytes=await index.fragment(round,k);
     if(!signal.aborted&&!stopped&&media.readyState==='open'){
       if(video.currentTime<now-.2||video.currentTime>now+6){stats.last=null;return}
       write(bytes);
     }
   }catch(e){fail(e)}finally{busy=false}
 }
 media.addEventListener('sourceopen',async()=>{
   if(sb||stopped||signal.aborted)return;
   try{
     const {value,error}=await ready;
     if(signal.aborted||stopped)return;
     if(error)throw error;
     index=value;stats.duration=index.duration;stats.mime=index.mime;
     if(!Source.isTypeSupported(index.mime))throw Error('设备不支持连续缓冲的视频编码');
     sb=media.addSourceBuffer(index.mime);
     video.dataset.loopDuration=String(index.duration);
     video.dataset.loopMode=managed?'managed':'continuous';
     media.duration=index.duration*2;
     sb.addEventListener('error',()=>fail('无法附加媒体片段'),opts);
     sb.addEventListener('updateend',fill,opts);
     timer=setInterval(fill,300);fill();
   }catch(e){fail(e)}
 },{once:true,signal});
 signal.addEventListener('abort',()=>{
   stopped=true;clearInterval(timer);clearTimeout(watchdog);
   if(video?.srcObject===media){video.pause();video.srcObject=null}
   if(objectURL)URL.revokeObjectURL(objectURL);
   if(video){
     if(managed)video.disableRemotePlayback=remoteDisabled;
     delete video.dataset.loopDuration;
     delete video.dataset.loopMode;
   }
 },{once:true});
 return {media,stats,bind(v){
   video=v;
   watchdog=setTimeout(()=>{fail('连续缓冲未能启动')},12000);
   v.addEventListener('loadeddata',()=>clearTimeout(watchdog),{once:true,signal});
   if(managed){remoteDisabled=v.disableRemotePlayback;v.disableRemotePlayback=true}
   // WebKit blocks MediaSource blob URLs from an opaque file:// origin.
   // Binding directly also avoids a second URL or media element.
   try{v.srcObject=media;stats.binding='object'}
   catch{
     try{objectURL=URL.createObjectURL(media);v.src=objectURL;stats.binding='url'}
     catch(err){queueMicrotask(()=>fail(err))}
   }
   v.addEventListener('error',()=>fail('设备无法播放连续缓冲流'),opts);
   v.addEventListener('seeking',fill,opts);
   media.addEventListener('startstreaming',fill,opts);
 },local:t=>withinMovie(t,index?.duration)};
}
