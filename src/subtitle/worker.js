// Isolated adapter for JASSUB 2.5.39 internals. No forks or dependency edits.
// A transferred bitmap is the fence between the libass draw and *both* views.
import { ASSRenderer } from 'jassub/dist/worker/worker.js';
import { THREAD_COUNT } from 'jassub/dist/worker/util.js';
import {systemText} from './system-text.mjs';
let renderer, surface, backend, drawText;
self.onmessage = async ({data:m})=>{
  try {
    if(m.kind==='init'){
      surface = new OffscreenCanvas(m.width,m.height);
      if(m.cues){
        drawText=systemText(surface,m.cues,m.scale);
        postMessage({kind:'ready',backend:'system',threads:1});
        return;
      }
      renderer = await new ASSRenderer({
        ...m, queryFonts:false, availableFonts:{}, defaultFont:'liberation sans',
        debug:false,libassGlyphLimit:1000,libassMemoryLimit:32
      },async()=>undefined,surface);
      // Match JASSUB's canvas-only path. Let libass derive blur, border and
      // shadow scaling from the ASS layout instead of the output raster.
      renderer._resizeCanvas(m.width,m.height,0,0);
      backend=renderer._gpurender.constructor.name;
      postMessage({kind:'ready',backend,threads:THREAD_COUNT});
    }else{
      const t=performance.now();
      // Force drawing since transferToImageBitmap consumes the previous surface.
      if(drawText)drawText(m.seconds);else renderer._draw(m.seconds,true);
      const image=surface.transferToImageBitmap();
      postMessage({kind:'frame',serial:m.serial,image,renderMs:performance.now()-t},[image]);
    }
  }catch(e){postMessage({kind:'error',error:String(e)+' '+(e.stack||'')});}
};
