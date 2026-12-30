// SRT without a selected face can contain characters absent from Liberation
// Sans. Use browser fallback fonts for that track. No system font file is read.
export function systemText(canvas,cues,scale){
  const ctx=canvas.getContext('2d')
  const {width,height}=canvas
  const size=Math.round(Math.min(height*.059,width*.072)*scale/100)
  const leading=size*1.3
  const ordered=[...cues].sort((a,b)=>a.start-b.start)
  let cursor=0,previous=-1,active=[]
  function linesFor(text){
    const lines=[[]], depth={b:0,i:0,u:0}
    let w=0
    for(const token of text.split(/(<\/?[biu]>|\n)/gi)){
      if(token==='\n'){lines.push([]);w=0;continue}
      if(/^<\/?[biu]>$/i.test(token)){
        const k=token.at(-2).toLowerCase()
        depth[k]=Math.max(0,depth[k]+(token[1]==='/'?-1:1))
        continue
      }
      if(!token)continue
      const font=(depth.i?'italic ':'')+(depth.b?'bold ':'')+size+'px sans-serif'
      ctx.font=font
      const n=ctx.measureText(token).width
      lines.at(-1).push({font,n,token,underline:depth.u>0})
      w+=n
      lines.at(-1).width=w
    }
    return lines
  }
  return seconds=>{
    const t=seconds*1000
    if(t<previous){cursor=0;active=[]}
    previous=t
    while(cursor<ordered.length && ordered[cursor].start<=t){
      const cue=ordered[cursor++]
      if(cue.end>t)active.push(cue)
    }
    active=active.filter(c=>c.end>t)
    ctx.clearRect(0,0,width,height)
    const lines=active.flatMap(c=>linesFor(c.body))
    ctx.textBaseline='alphabetic'
    ctx.fillStyle='white'
    ctx.strokeStyle='#101015'
    ctx.lineJoin='round'
    ctx.lineWidth=Math.max(2,size*.096)
    let y=height*.94-(lines.length-1)*leading
    for(const line of lines){
      if(line.width){
        ctx.save()
        ctx.translate(width/2,y)
        ctx.scale(Math.min(1,width*.94/line.width),1)
        let x=-line.width/2
        for(const run of line){
          ctx.font=run.font
          ctx.strokeText(run.token,x,0)
          ctx.fillText(run.token,x,0)
          if(run.underline)ctx.fillRect(x,size*.1,run.n,Math.max(1,size*.055))
          x+=run.n
        }
        ctx.restore()
      }
      y+=leading
    }
  }
}
