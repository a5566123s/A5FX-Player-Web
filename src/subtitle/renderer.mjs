// Keep position, drawing coordinates and animation timing in ASS script units.
// Scale the style font size and explicit override sizes, never vector paths.
export function scaleText(text,percent){
  if(percent===100)return text
  let field=2
  const scale=value=>String(Math.round(Number(value)*percent*100)/10000)
  return text.replace(/[^\n\r]+/g,line=>{
    if(/^\s*Format\s*:/i.test(line)){
      field=line.slice(line.indexOf(':')+1).split(',').findIndex(x=>x.trim().toLowerCase()==='fontsize')
    }else if(/^\s*Style\s*:/i.test(line)&&field>=0){
      const values=line.split(',')
      if(Number(values[field])>0)values[field]=scale(values[field])
      return values.join(',')
    }else if(/^\s*Dialogue\s*:/i.test(line)){
      return line.replace(/\{[^{}]*\}/g,block=>block.replace(/(\\fs)(\d+(?:\.\d+)?)/gi,(_,tag,value)=>tag+scale(value)))
    }
    return line
  })
}

export function renderer(root,video,view,clock,assets,signal,notify){
  let running, generation=0, timeout, size='', cancel
  const $=id=>root.getElementById(id)
  function reset(){
    generation++
    clearTimeout(timeout)
    running?.terminate()
    running=null
    cancel?.()
    cancel=null
    size=''
    view.reset()
  }
  signal.addEventListener('abort',reset,{once:true})
  function dimensions(){
    const w=video.videoWidth,h=video.videoHeight,limit=Number($('resolution').value)
    const factor=Math.min(1,limit*16/9/Math.max(w,h),limit/Math.min(w,h))
    return [Math.max(1,Math.round(w*factor)),Math.max(1,Math.round(h*factor))]
  }
  async function render(settings){
    reset()
    if(!video.videoWidth||signal.aborted)return
    const id=generation
    const [width,height]=dimensions()
    size=[width,height].join(' × ')
    const binary=settings.cues?undefined:await assets.binary()
    if(id!==generation||signal.aborted)return
    return new Promise((resolve,reject)=>{
      const instance=running=new Worker(assets.renderWorker,{name:'a5fx-bitmap'})
      cancel=resolve
      const failed=message=>{
        if(id!==generation)return
        cancel=null
        reset()
        notify(message,true)
        reject(Error(message))
      }
      timeout=setTimeout(()=>failed('字幕渲染器启动超时'),20000)
      instance.onerror=e=>failed(e.message||'字幕渲染器无法启动')
      instance.onmessage=({data})=>{
        if(id!==generation){data.image?.close();return}
        if(data.kind==='error'){failed(data.error);return}
        if(data.kind==='ready'){
          clearTimeout(timeout)
          cancel=null
          view.bind(instance,width,height)
          $('canvasSize').textContent=size
          clock.refresh()
          resolve()
        }else view.commit(data)
      }
      const subContent=scaleText(settings.subContent,Number($('textScale').value))
      instance.postMessage({kind:'init',binary,width,height,fonts:settings.fonts,subContent,cues:settings.cues,scale:Number($('textScale').value)})
    })
  }
  return {render,reset,needsResize:()=>size!==dimensions().join(' × ')}
}
