import {seekGate} from './seek-gate.mjs';
import {movieRate,frameTime,frameAt} from './frame-rate.mjs';

export function clock(video,file,view,signal,notice) {
  const webkit=/Apple Computer/.test(navigator.vendor)||/iP(hone|ad|od)/.test(navigator.userAgent);
  let rate=null,goal=null,attempt=0,lastFrame=null,confirmedTime=null,seekTimer,frameHandle;
  let estimatedStep=false;
  let snapshotAllowed=typeof VideoFrame==='function';
  const opts={signal};
  const {enqueue,invalidate,layout}=view;
  if(file)movieRate(file).then(r=>{if(!signal.aborted)rate=r});
  const gate=seekGate(video,{signal,land,notice,enabled:webkit,
    nearTarget:(pts,t)=>rate&&Math.abs(frameAt(pts,rate)-frameAt(t,rate))<=1});
  function onFrame(_,meta){
    frameHandle=video.requestVideoFrameCallback(onFrame);
    if(document.hidden||!Number.isFinite(meta.mediaTime))return;

    // A running seek can deliver callbacks for the pre-seek picture. Do not
    // cache them for seeked. WebKit can also report the requested point
    // inside the frame, instead of its actual presentation timestamp.
    if(gate.frame(meta.mediaTime)||video.seeking&&!video.paused)return;
    if(webkit&&!video.paused&&meta.mediaTime>video.currentTime+.002)return;
    const pts=webkit&&rate
      ?frameTime(frameAt(meta.mediaTime,rate),rate,0):meta.mediaTime;
    if(video.paused&&goal!==null&&rate&&frameAt(pts,rate)!==goal)return;
    clearTimeout(seekTimer);
    confirmedTime=lastFrame=pts;
    if(video.seeking)return;
    goal=null;attempt=0;
    // Even at 24 fps a delayed callback may describe the preceding frame.
    // Use the timestamp of the actual pixels. VideoFrame wraps the element's
    // decoded frame and is closed immediately after copying to the staging slot.
    const interval=rate?.vfr?rate.minMs/1000:rate?.den/rate?.num;
    if(snapshotAllowed&&rate&&(!webkit||interval<1/45&&pts>0)&&!video.paused){
      let frame;
      try{frame=new VideoFrame(video)}catch{snapshotAllowed=false}
      if(frame)try{
        const time=frame.timestamp/1e6;
        if(Number.isFinite(time)&&(time>0||time===0&&pts===0)&&
           (Math.abs(time-pts)<2.5*interval||!webkit&&Math.abs(time-video.currentTime)<2.5*interval)){


          confirmedTime=lastFrame=time;
          enqueue(time,'snapshot',frame);return;
        }
        // Do not let a transient discontinuity disable all subsequent snapshots.
        if(webkit&&time===0)snapshotAllowed=false;
        if(!webkit&&time>0)return;
      }finally{frame.close()}
    }
    enqueue(pts);
  }
  function seekFallback(){
    clearTimeout(seekTimer);

    seekTimer=setTimeout(()=>{
      if(signal.aborted||gate.busy||video.seeking||!view.waiting||!video.paused)return;
      if(rate){
        const n=goal??frameAt(video.currentTime,rate);
        // Paused intra-frame seeks need not generate another frame callback.
        if(confirmedTime!=null&&frameAt(confirmedTime,rate)===n){
          goal=null;attempt=0;lastFrame=confirmedTime;
          enqueue(confirmedTime,'confirmed');return;
        }
        if(attempt<2){
          goal=n;
          const pos=frameTime(n,rate,[.68,.28][attempt++]);
          video.currentTime=Math.min(pos,video.duration-.0001);return;
        }
      }
      if(!rate && video.readyState>=2)enqueue(video.currentTime);
      else notice('尚未确认定位画面，请再定位一次或继续播放。');
    },120);
  }
    video.addEventListener('seeking',()=>{
      const resume=gate.seeking();
      clearTimeout(seekTimer);
      // Keep an already paired picture until the requested step is ready.
      // Unrelated scrubs must still clear stale content.
      const target=rate&&video.paused?frameAt(video.currentTime,rate):null;
      const stepping=video.paused&&(estimatedStep||(target!==null&&target===goal));
      estimatedStep=false;
      const wrap=video.loop&&!video.paused&&!gate.busy&&goal==null&&lastFrame!=null&&rate&&
        Number.isFinite(video.duration)&&frameAt(video.currentTime,rate)===0&&
        frameAt(lastFrame,rate)>=Math.max(1,frameAt(video.duration-.0001,rate)-2);
      lastFrame=null;invalidate(stepping||resume||wrap);
      if(gate.busy)return;
      if(goal!==target)attempt=0;
      goal=target;
    },opts);
    video.addEventListener('play',()=>{estimatedStep=false;gate.playing();if(!gate.busy)goal=null;attempt=0;clearTimeout(seekTimer)},opts);
    video.addEventListener('seeked',()=>{
      gate.seeked();
      if(video.paused && lastFrame!=null && view.waiting){
        goal=null;attempt=0;enqueue(lastFrame,'seeked');
      }
      seekFallback();layout();
    },opts);
    video.addEventListener('pause',()=>{gate.paused();if(view.waiting)seekFallback()},opts);
  function seek(t){
    if(!Number.isFinite(t))return;
    if(gate.request(Math.max(0,t))){
      goal=rate?frameAt(t,rate):null;
      clearTimeout(seekTimer);lastFrame=null;invalidate(true);return;
    }
    land(t);
  }
  function land(t){
    if(!Number.isFinite(video.duration))return;
    video.pause();
    const target=Math.max(0,Math.min(t,video.duration-.0001));
    goal=rate?frameAt(target,rate):null;attempt=0;
    gate.remember(target);
    video.currentTime=target;
  }
  function step(d){
    if(!Number.isFinite(video.duration))return false;
    // A URL without an MP4 index uses the host's measured frame duration.
    // Its fallback seek still needs the same atomic picture replacement.
    if(!rate){estimatedStep=true;return false}
    // A burst of button presses advances the pending target, not the old image.
    const n=goal??frameAt(confirmedTime??video.currentTime,rate);
    const last=rate.vfr?rate.count-1:Math.max(0,Math.ceil(video.duration*rate.num/rate.den-.0001)-1);
    seek(frameTime(Math.min(last,Math.max(0,n+d)),rate));
    return true;
  }
  function refresh(){
    if(signal.aborted||video.seeking||gate.busy||video.readyState<2||document.hidden)return;
    if(lastFrame!=null)enqueue(lastFrame,'refresh');
    else if(video.paused) {
      // A track can be attached to a frame presented before this clock existed.
      const pts=rate?frameTime(frameAt(video.currentTime,rate),rate,0):video.currentTime;
      lastFrame=confirmedTime=pts;enqueue(pts,'attach');
    }
  }
  document.addEventListener('visibilitychange',refresh,opts);
  video.addEventListener('loadeddata',refresh,opts);
  video.addEventListener('emptied',()=>{
    // A loop toggle can rebind this element while a paused step is pending.
    clearTimeout(seekTimer);gate.reset();attempt=0;
    estimatedStep=false;confirmedTime=lastFrame=goal=null;invalidate();
  },opts);
  signal.addEventListener('abort',()=>{clearTimeout(seekTimer);video.cancelVideoFrameCallback(frameHandle)},{once:true});
  frameHandle=video.requestVideoFrameCallback(onFrame);
  return {step,refresh,get stepPending(){return gate.busy||view.holding}};
}
