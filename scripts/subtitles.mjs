import {build} from 'esbuild'
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import woff from 'wawoff2'

const root=fileURLToPath(new URL('../',import.meta.url))
const base='node_modules/jassub/dist/wasm/jassub-worker'
// file:// cannot rely on module imports between opaque Blob origins. Bundle
// the selected Emscripten loader statically; feed the WASM bytes to instantiate.
// Only packaging changes here. Keep upstream files and rendering logic intact.
async function runtime(modern){
  const loader=base+(modern?'-modern':'')+'.js';
  const result=await build({absWorkingDir:root,entryPoints:['src/subtitle/worker.js'],format:'iife',bundle:true,write:false,
    target:'es2022',keepNames:true,minify:true,plugins:[{name:'offline',setup(b){
      // Local playback never queries a remote font service. Exclude the
      // install-time Google font catalog so offline builds are reproducible.
      b.onResolve({filter:/^lfa-ponyfill$/},()=>({path:'no-remote-fonts',namespace:'local-only'}))
      b.onLoad({filter:/.*/,namespace:'local-only'},()=>({contents:'export const queryRemoteFonts = async () => []'}))
      // Embedded workers run without secondary Emscripten thread files even
      // on cross-origin isolated pages.
      b.onLoad({filter:/\/worker\/util\.js$/},({path})=>({
        contents:read(path,'utf8').replace(/export const THREAD_COUNT = [^;]+;/,'export const THREAD_COUNT = 1;'),loader:'js'
      }))
      b.onLoad({filter:/\/worker\/worker\.js$/},({path})=>{
        const source=read(path,'utf8');
        const patched=source.replace(/const \{ default: WASM \} = await import\(.*?;/g,
          'const WASM = options => offlineModule({...options, bytes:data.binary});');
        if(patched===source)throw Error('unrecognized JASSUB worker');
        return {contents:"import offlineModule from 'jassub/dist/wasm/"+loader.split('/').pop()+"';\n"+patched,loader:'js'};
      });
      b.onLoad({filter:/\/wasm\/jassub-worker(-modern)?\.js$/},({path})=>{
        const code=read(path,'utf8').replace(/WebAssembly\.instantiateStreaming\(fetch\(new URL\(".*?", import.meta.url\)\), imports\)/,
          'WebAssembly.instantiate(moduleArg.bytes, imports)')
          .replace(/new URL\("jassub-worker(?:-modern)?\.js", import.meta.url\)/,'moduleArg.__workerUrl');
        if(code.includes('import.meta')||!code.includes('instantiate(moduleArg.bytes,'))throw Error('unrecognized WASM loader');
        return {contents:code,loader:'js'};
      });
    }}]});
  return Buffer.from(result.outputFiles[0].contents);
}
async function bundle(entry,define={}){
  const r=await build({absWorkingDir:root,entryPoints:['src/subtitle/'+entry],write:false,format:'iife',
    bundle:true,target:'es2022',minify:true,define})
  return Buffer.from(r.outputFiles[0].contents)
}
export async function buildSubtitles(extension=false){
  const cwd=process.cwd()
  process.chdir(root)
  try {
    const dir=extension?'extension/dist/':'dist/'
    mkdirSync(dir,{recursive:true})
    const parts={
      'libass.js':await runtime(false),'libass-simd.js':await runtime(true),
      'libass.wasm':read(base+'.wasm'),'libass-simd.wasm':read(base+'-modern.wasm'),
      'font-worker.js':await bundle('font-worker.js'),
      'default.ttf':Buffer.from(await woff.decompress(read('node_modules/jassub/dist/default.woff2')))
    }
    const data={}
    for(const [name,bytes] of Object.entries(parts)){
      if(extension)write(dir+name,bytes)
      else data[name]=bytes.toString('base64')
    }
    const module=await bundle('entry.mjs',{__EXTENSION__:String(extension),__ASSETS__:JSON.stringify(data)})
    write(dir+'a5fx-subtitles.js',module)
    if(!extension)write(dir+'a5fx-player.full.js',Buffer.concat([read(dir+'a5fx-player.js'),Buffer.from('\n;'),module]))
    const third=JSON.parse(read('node_modules/jassub/package.json'))
    write(dir+'THIRD-PARTY.txt',[
      'JASSUB '+third.version+' • '+third.license,'https://github.com/libass/JavascriptSubtitlesOctopus',
      'https://github.com/ThaUnknown/jassub',read('node_modules/jassub/LICENSE','utf8'),
      'Liberation Sans\nDigitized data copyright (c) 2010 Google Corporation.\nCopyright (c) 2012 Red Hat, Inc.',
      read('OFL-1.1.txt','utf8'),read('THIRD-PARTY-NOTICES.txt','utf8')].join('\n\n'))
  } finally {process.chdir(cwd)}
}
if(process.argv[1]===fileURLToPath(import.meta.url))await buildSubtitles()
