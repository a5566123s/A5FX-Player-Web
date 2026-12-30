// Keep the element's own clock and audio track. Never adjust subtitle time.
// WebKit can expose a stale frame if paused before presentation has started.
// Its first audio block can also be out of phase after a seek while paused.
export function seekGate(v,{signal,land,notice,enabled,nearTarget}){
  let active=null,previous=null,count=0,pausedAt=null,ready=false,resuming=null;
  const stats={enabled,cold:0,resumes:0,cancelled:0,expired:0,last:null};
  function release(){
    const a=active;
    if(!a)return;
    clearTimeout(a.timer);active=null;
    v.style.opacity=a.opacity;
    if(v.muted!==a.muted)v.muted=a.muted;
    return a;
  }
  function cancel(){
    if(active){stats.cancelled++;release()}
  }
  signal.addEventListener('abort',cancel,{once:true});
  function finish(expired=false){
    const a=active;
    if(!a)return;
    if(expired)stats.expired++;
    const pause=a.cold||v.paused||expired;
    if(pause)v.pause();
    release();
    const target=Math.min(a.target,Math.max(0,v.duration-.0001));
    stats.last={type:a.cold?'cold':'resume',target,frames:count,ms:Math.round(performance.now()-a.start),expired};
    if(!Number.isFinite(target))return;
    if(pause)ready=true;
    if(pause)land(target);
    else {
      // Seek with the playback clock already running. Discard the priming
      // callbacks, then let the next actual presentation drive composition.
      pausedAt=null;
      resuming=target;
      v.currentTime=target;
    }
    if(expired)notice('视频时钟未就绪，已暂停。请点击播放重试。');
  }
  function begin(target,cold){
    const a=active={target,cold,muted:v.muted,opacity:v.style.opacity,start:performance.now()};
    previous=null;count=0;
    if(cold)stats.cold++;else stats.resumes++;
    v.muted=true;
    v.style.opacity='0';
    a.timer=setTimeout(()=>finish(true),1800);
    // Near the end there may not be enough frames left to prime the clock.
    if(v.duration-v.currentTime<.35){
      a.rewinding=true;v.currentTime=0;
    }
    if(v.paused)v.play().catch(()=>{if(active===a)finish(true)});
  }
  return {
    stats,
    get busy(){return !!active},
    reset(){cancel();ready=false;previous=pausedAt=resuming=null;count=0},
    request(t){
      resuming=null;
      if(!enabled)return false;
      if(active?.cold){active.target=t;return true}
      cancel();
      if(ready)return false;
      begin(t,true);return true;
    },
    remember(t){pausedAt=t},
    seeking(){
      const resume=resuming;
      resuming=null;
      if(active){
        // A new native scrub or keyboard seek supersedes the pending target.
        if(active.rewinding&&v.currentTime<.05){active.rewinding=false;return !active.cold}
        if(Math.abs(active.target-v.currentTime)<.001)return;
        cancel();
      }
      if(enabled&&!ready&&v.paused&&v.currentTime>0){
        begin(v.currentTime,true);return;
      }
      if(v.paused)pausedAt=v.currentTime;
      else if(!v.seeking||Math.abs(v.currentTime-pausedAt)>.001)pausedAt=null;
      return resume!=null&&!v.paused&&Math.abs(v.currentTime-resume)<.05;
    },
    paused(){
      if(active&&!active.settling&&v.paused)finish();
    },
    seeked(){
      resuming=null;
      if(!active&&v.paused)pausedAt=v.currentTime;
    },
    playing(){
      if(active?.settling&&!v.paused)cancel();
      if(active||!enabled||v.paused)return;
      const t=pausedAt;pausedAt=null;
      if(t>0&&Number.isFinite(v.duration)&&Math.abs(v.currentTime-t)<.1)begin(t,false);
    },
    frame(pts){
      if(!enabled)return false;
      if(!v.paused&&!v.seeking&&pts!==previous){
        previous=pts;
        if(++count>=3){
          // An intra-frame seek may not cause another presentation.
          // Leave the target's immediate vicinity before pausing, so the
          // final seek can be verified by a fresh video frame callback.
          if(active?.cold&&count<7&&nearTarget(pts,active.target))return true;
          ready=true;
          if(active?.cold){
            // A high-rate decoder can still have a picture queued at pause.
            // Drain its presentation before changing the media position.
            const a=active;
            a.settling=true;v.pause();
            requestAnimationFrame(()=>requestAnimationFrame(()=>{
              if(active===a&&v.paused)finish();
            }));
            return true;
          }
          if(active){finish();return true}
        }
      }
      return !!active;
    }
  };
}
