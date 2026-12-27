// Opt-in live check. No site credentials, download tool or page script injection.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {expect} from '@playwright/test';
import {openChrome} from './browser.mjs';

const out = '.local/preview';
await mkdir(out, {recursive:true});
const {page,ctx,action} = await openChrome();
const bar = page.locator('#a5fx-controls');
const area = page.locator('#playerWrap .bpx-player-video-area').first();
const video = area.locator('.bpx-player-video-wrap > video').first();
const canvas = page.locator('#a5fx-surface canvas');
const button = selector => bar.locator(selector);
const errors = [];
page.on('pageerror',error => { if (error.stack?.includes('chrome-extension://')) errors.push(error.message); });

async function snapshot(name) {
  await page.waitForTimeout(300);
  const bounds = await bar.boundingBox();
  const title = await page.locator('h1').first().boundingBox();
  const top = Math.max(0,Math.floor(title.y - 20));
  const clip = {x:Math.floor(bounds.x)-18,y:top,width:Math.ceil(bounds.width)+36,
    height:Math.ceil(bounds.y+bounds.height)+10-top};
  await page.screenshot({path:out+'/'+name+'.png',clip});
}
async function seek(time) {
  await video.evaluate((v,t)=>{v.pause();v.currentTime=t},time);
  await expect.poll(()=>video.evaluate(v=>!v.seeking && v.readyState>=2)).toBe(true);
}
async function verify(id,time,main) {
  await page.goto('https://www.bilibili.com/video/'+id+'/',{waitUntil:'domcontentloaded',timeout:30000});
  await expect.poll(()=>video.evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
  await video.evaluate(v=> {
    window.original=v;
    window.initialSrc=v.currentSrc;
    window.videoAdds=0;
    new MutationObserver(records=>{
      for (const r of records) for (const el of r.addedNodes) {
        if (el.nodeType===1) window.videoAdds+=Number(el.matches('video'))+el.querySelectorAll('video').length;
      }
    }).observe(v.closest('#playerWrap'),{childList:true,subtree:true});
  });
  console.log(id,await page.title(),await video.evaluate(v=>[v.currentSrc.split(':')[0],v.videoWidth,v.videoHeight]));
  if (await video.evaluate(v=>v.paused)) await video.evaluate(v=>v.play());
  await action();
  await expect(bar).toBeVisible();
  await expect(button('[data-view=full]')).toHaveAttribute('aria-pressed','true');
  // Guest playback can start paused behind the site's optional sign-in prompt.
  await expect.poll(async()=>{
    const close = page.locator('.bili-mini-close-icon:visible, .bili-mini-close:visible, .bili-login-panel-close:visible').first();
    if (await close.isVisible()) await close.click();
    return video.evaluate(async v=>{
      if (v.paused) await v.play().catch(()=>{});
      return v.currentTime;
    });
  }, {timeout:10000}).toBeGreaterThan(1.4);
  const dismiss = area.locator('.bpx-player-toast-cancel').first();
  if (await dismiss.isVisible()) await dismiss.click({timeout:2000}).catch(()=>{});
  await page.mouse.move(1170,940);
  await seek(time);
  if (main) await snapshot('original');
  const initialWidth = (await area.boundingBox()).width;
  for (const mode of ['top','bottom','dual']) {
    await button('[data-view='+mode+']').click();
    if (mode==='dual') await expect(canvas).toBeVisible();
    else {
      await expect(canvas).toBeHidden();
      await expect.poll(async()=>Math.round((await video.boundingBox()).width/initialWidth*10)).toBe(13);
    }
    if (main && mode!=='top') await snapshot(mode);
  }
  await button('[data-zoom-in]').click();
  await expect(button('[data-zoom-value]')).toHaveText('1.4×');
  await button('[data-zoom-reset]').click();
  await expect(button('[data-zoom-value]')).toHaveText('1.3×');
  await video.evaluate(v=>v.play());
  await expect.poll(()=>video.evaluate(v=>v.currentTime)).toBeGreaterThan(time+.35);
  await button('[data-axis=vertical]').click();
  await expect(button('[data-view=sides]')).toHaveAttribute('aria-pressed','true');
  await expect(canvas).toBeVisible();
  const base=await video.evaluate(v=>v.currentTime);
  await expect.poll(()=>video.evaluate(v=>v.currentTime)).toBeGreaterThan(base+.3);
  for (const side of ['left','right','sides']) {
    await button('[data-view='+side+']').click();
    await expect(canvas).toBeVisible();
    const a=await video.boundingBox(), b=await canvas.boundingBox();
    assert(a.x+a.width<=b.x+1,'side panel must leave original visible');
  }
  if (main) {await seek(16); await snapshot('sides');}
  await button('[data-axis=horizontal]').click();
  await seek(time);
  const getTime=()=>video.evaluate(v=>v.currentTime);
  const frame=button('[data-frame="1"]');
  await frame.click();
  await expect.poll(getTime).toBeGreaterThan(time);
  const delta=await getTime()-time;
  assert(delta < .14);
  await frame.hover();
  await page.mouse.down();
  await expect.poll(getTime).toBeGreaterThan(time+.13);
  await page.mouse.up();
  await page.waitForTimeout(200);
  const stop=await getTime();
  await page.waitForTimeout(350);
  assert.equal(await getTime(),stop);
  await button('[data-frame="-1"]').click();
  await expect.poll(getTime).toBeLessThan(stop);
  console.log('7 views, playback, zoom and frame controls OK',await button('time').getAttribute('title'));
  if (main) {
    await button('[data-view=full]').click();
    await seek(91);
    await snapshot('dialogue-original');
    await button('[data-view=bottom]').click();
    await button('[data-zoom-in]').click();
    await page.mouse.move(1170,940);
    await snapshot('dialogue');
    await page.screenshot({path:out+'/bilibili.png'});
    await area.hover();
    const web = area.locator('.bpx-player-ctrl-web').first();
    await web.click({timeout:4000});
    await expect(bar).toHaveAttribute('data-floating','');
    await button('[data-view=dual]').click();
    await expect(canvas).toBeVisible();
    await page.mouse.move(5,360);
    await page.waitForTimeout(2300);
    await expect(button('.glass')).toHaveCSS('opacity','0');
    await area.hover();
    await web.click();
    await expect(bar).not.toHaveAttribute('data-floating','');
    await area.hover();
    const full = area.locator('.bpx-player-ctrl-full').first();
    await full.click();
    await page.waitForFunction(()=>!!document.fullscreenElement);
    await expect(bar).toHaveAttribute('data-floating','');
    await button('[data-view=full]').click();
    await page.evaluate(()=>document.exitFullscreen());
    await expect(bar).not.toHaveAttribute('data-floating','');
    console.log('Bilibili web and native fullscreen OK');
  }
  await video.evaluate(v=>v.play());
  await button('[data-close]').click();
  await expect(bar).toHaveCount(0);
  await expect(canvas).toHaveCount(0);
  const current=await getTime();
  await expect.poll(getTime).toBeGreaterThan(current+.15);
  await action();
  await expect(bar).toBeVisible();
  await action();
  await expect(bar).toHaveCount(0);
  const result=await video.evaluate(v=>({same:v===window.original,src:v.currentSrc===window.initialSrc,adds:window.videoAdds,playing:!v.paused}));
  console.log('exit and toolbar toggle',result);
  assert.deepEqual(result,{same:true,src:true,adds:0,playing:true});
  assert.deepEqual(errors,[]);
}
try {
  await verify('BV1yGHFenEVc',16,true);
  await verify('BV1Ns411G7gJ',6.8,false);
} catch(e) {
  console.error('Visible close buttons',await page.locator('[class*="close"]:visible').evaluateAll(items=>items.slice(0,10).map(e=>e.className)));
  throw e;
} finally {await ctx.close();}
