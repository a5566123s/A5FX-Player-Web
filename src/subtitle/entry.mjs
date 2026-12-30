import {manager} from './font-manager.mjs'
import {compositor} from './compositor.mjs'
import {clock} from './clock.mjs'
import {renderer} from './renderer.mjs'

// Both hosts run this implementation. MV3 workers always start from packaged
// extension URLs. The web bundle also works under file:// without fetch.
const packed=__ASSETS__
async function bytes(name){
  if(__EXTENSION__){
    const response=await fetch(chrome.runtime.getURL(name))
    if(!response.ok)throw Error('未找到本地字幕资源')
    return new Uint8Array(await response.arrayBuffer())
  }
  return Uint8Array.from(atob(packed[name]),c=>c.charCodeAt(0))
}
async function resources(signal){
  const simd=WebAssembly.validate(Uint8Array.of(0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11))
  const base=simd?'libass-simd':'libass'
  async function script(name){
    if(__EXTENSION__)return chrome.runtime.getURL(name)
    const data=await bytes(name)
    signal.throwIfAborted()
    const url=URL.createObjectURL(new Blob([data],{type:'text/javascript'}))
    signal.addEventListener('abort',()=>URL.revokeObjectURL(url),{once:true})
    return url
  }
  let wasm
  return {renderWorker:await script(base+'.js'),fontWorker:await script('font-worker.js'),
    builtin:await bytes('default.ttf'),binary:()=>wasm??=bytes(base+'.wasm')}
}
async function create({root,video,file,signal,notify}){
  const $=id=>root.getElementById(id)
  const assets=await resources(signal)
  signal.throwIfAborted()
  let text='',name='',session,render,timing,view,timer,revision=0
  const fail=e=>{if(!signal.aborted)notify(e.message||String(e),true)}
  function stop(){
    revision++
    clearTimeout(timer)
    session?.abort()
    session=render=timing=view=null
    $('canvasSize').textContent=''
  }
  signal.addEventListener('abort',stop,{once:true})
  function attach(){
    if(session)return
    if(!video.requestVideoFrameCallback)throw Error('浏览器不支持视频帧回调')
    session=new AbortController()
    const opts={signal:session.signal}
    view=compositor(root,video,opts.signal,fail)
    view.setDelay(Number($('delay').value))
    timing=clock(video,file,view,opts.signal,fail)
    render=renderer(root,video,view,timing,assets,opts.signal,notify)
    const resized=()=>{if(video.videoWidth&&render?.needsResize())reload().catch(fail)}
    video.addEventListener('loadedmetadata',resized,opts)
    video.addEventListener('resize',resized,opts)
    video.addEventListener('emptied',()=>render.reset(),opts)
  }
  async function reload(){
    signal.throwIfAborted()
    const id=++revision
    const settings=await fonts.prepare(text,!!text)
    if(signal.aborted||!text||revision!==id)return
    attach()
    await render.render(settings)
    if(signal.aborted||revision!==id)return
    const missing=fonts.summary().required.filter(row=>row.usage==='text' && row.source==='missing')
    $('manageFonts').textContent=missing.length?'字体管理 · 缺 '+missing.length:'字体管理'
  }
  const fonts=manager(assets.fontWorker,assets.builtin,reload,async(filename,data)=>{
    name=filename;text=data
    $('trackName').textContent=name
    $('removeTrack').disabled=false
    await reload()
  },$,signal)
  await fonts.init
  signal.throwIfAborted()
  function remove(){
    stop()
    text=name=''
    $('trackName').textContent='未加载外挂字幕'
    $('removeTrack').disabled=true
    $('manageFonts').textContent='字体管理'
    fonts.reset()
  }
  $('delay').addEventListener('input',()=>{
    view?.setDelay(Number($('delay').value))
    timing?.refresh()
  },{signal})
  for(const id of ['resolution','textScale']){
    $(id).addEventListener('change',()=>{
      clearTimeout(timer)
      if(text)timer=setTimeout(()=>reload().catch(fail),80)
    },{signal})
  }
  return {
    remove,
    step:d=>timing?.step(d)??false,
    get stepPending(){return timing?.stepPending??false},
    fonts:(files,remember)=>fonts.add(files,remember),
    subtitle:f=>fonts.subtitle(f),
    state:()=>({name,fonts:fonts.summary(),size:$('canvasSize').textContent})
  }
}

customElements.get('a5fx-player').subtitleFactory=create
