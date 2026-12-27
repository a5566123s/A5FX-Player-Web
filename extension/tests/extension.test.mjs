import test from 'node:test';
import assert from 'node:assert/strict';
import {expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {extensionDir,openChrome} from './browser.mjs';

const manifest = JSON.parse(await readFile(join(extensionDir,'manifest.json')));
test('only user-triggered injection with locally bundled code', async () => {
  assert.equal(manifest.manifest_version,3);
  assert.equal(manifest.version,JSON.parse(await readFile('package.json')).version);
  assert.deepEqual(manifest.permissions,['activeTab','scripting']);
  assert(!manifest.host_permissions && !manifest.content_scripts && !manifest.web_accessible_resources);
  assert.equal(manifest.action.default_popup,undefined);
  assert.equal(manifest.commands._execute_action.suggested_key.default,'Alt+Shift+V');
  assert.deepEqual(manifest.commands['open-local'].suggested_key,{default:'Alt+Shift+L',mac:'Option+Shift+L'});
  for (const path of Object.values(manifest.icons)) assert((await readFile(join(extensionDir,path))).length>0);
  const content = await readFile(join(extensionDir,'content.js'),'utf8');
  assert.doesNotMatch(content,/\bfetch\(|XMLHttpRequest|\.src\s*=\s*['"]https:|\.load\(\)/);
});

// All navigation and media in this test are fulfilled locally, including the Bilibili-shaped fixture.
test('Chrome action, input, layout and cleanup', {timeout:55000}, async t => {
  const {ctx,page,worker,action} = await openChrome();
  t.after(()=>ctx.close());
  const movie = await readFile('../public/sample.mp4');
  let requests = 0;
  const html = `<!doctype html><meta charset="utf-8"><style>
  body{width:1050px;margin:16px} .bpx-player-video-area {aspect-ratio:16/9}
  .bpx-player-video-perch,.bpx-player-video-wrap,video{width:100%;height:100%}
  .bpx-player-video-perch{position:relative;overflow:hidden}
  </style>
  <div id="playerWrap"><div class="bpx-player-video-area"><div class="bpx-player-video-perch">
    <div class="bpx-player-video-wrap"><video src="/movie.mp4" autoplay muted loop></video></div>
  </div></div></div>`;
  await page.route('**/*', async route=>{
    const url = new URL(route.request().url());
    if (url.pathname==='/movie.mp4') {
      requests++;
      const start = Number(route.request().headers().range?.match(/bytes=(\d+)-/)?.[1] || 0);
      return route.fulfill({status:206,body:movie.subarray(start),contentType:'video/mp4',
        headers:{'Content-Range':'bytes '+start+'-'+(movie.length-1)+'/'+movie.length,'Accept-Ranges':'bytes'}});
    }
    if (route.request().resourceType()==='document')
      return route.fulfill({contentType:'text/html',body:url.pathname==='/video/empty'?'No video':html});
    return route.fulfill({status:204});
  });
  const badge=()=>worker.evaluate(async()=>{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    return chrome.action.getBadgeText({tabId:tab.id});
  });
  const bar=page.locator('#a5fx-controls');
  const localUrl=new URL('/local.html',worker.url()).href;
  const activeTab=()=>worker.evaluate(async()=>{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    return tab.id;
  });
  let localPage;
  let localTabId;
  for (const url of ['https://www.bilibili.com.example.test/video/foo','https://www.bilibili.com/not-video/']) {
    await page.goto(url);
    await page.bringToFront();
    const originalTabId=await activeTab();
    const originalDocument=await page.evaluateHandle(()=>document);
    const originalMarkup=await page.locator('html').evaluate(html=>html.outerHTML);
    if (!localPage) {
      [localPage]=await Promise.all([ctx.waitForEvent('page'),action()]);
      await localPage.waitForURL(localUrl);
      await localPage.evaluate(()=>{ window.__a5fxTestState='preserved'; });
      await expect.poll(activeTab).not.toBe(originalTabId);
      localTabId=await activeTab();
    } else {
      await action();
      await expect.poll(activeTab).toBe(localTabId);
      assert.equal(ctx.pages().length,2);
      assert.equal(localPage.url(),localUrl);
      assert.equal(await localPage.evaluate(()=>window.__a5fxTestState),'preserved');
    }
    assert.equal(page.url(),url);
    assert(await page.evaluate(original=>original===document,originalDocument));
    await originalDocument.dispose();
    assert.equal(await page.locator('html').evaluate(html=>html.outerHTML),originalMarkup);
    assert.equal(await worker.evaluate(tabId=>chrome.action.getBadgeText({tabId}),originalTabId),'');
    await expect(bar).toHaveCount(0);
  }
  await localPage.close();
  await page.bringToFront();
  await page.goto('https://www.bilibili.com/video/empty');
  await action();
  await expect.poll(badge).toBe('无视频');
  await page.goto('https://www.bilibili.com/video/fixture');
  await page.waitForFunction(()=>document.querySelector('video').currentTime>.1);
  await expect(bar).toHaveCount(0);
  const initial = requests;
  const original = await page.locator('video').evaluate(v=>v.outerHTML);
  await action();
  await expect(bar).toBeVisible();
  await expect.poll(badge).toBe('');
  await bar.locator('[data-view=dual]').click();
  const canvas = page.locator('#a5fx-surface canvas');
  await expect(canvas).toBeVisible();
  await expect.poll(()=>canvas.evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data
    .some((x,i)=>i%4!==3&&x>70))).toBe(true);
  const problem=await page.evaluate(()=>{
    const host=document.getElementById('a5fx-controls');
    const bad=[];
    for (let w=320; w<=1240; w+=5) {
      document.body.style.width=w+'px';
      const box=host.getBoundingClientRect();
      for (const btn of host.shadowRoot.querySelectorAll('button')) {
        const r=btn.getBoundingClientRect();
        if (r.left<box.left||r.right>box.right) bad.push([w,btn.getAttribute('aria-label')]);
      }
    }
    return bad;
  });
  assert.deepEqual(problem,[]);
  await bar.locator('[data-axis=vertical]').click();
  await bar.locator('[data-view=right]').click();
  await bar.locator('[data-subtitles]').click();
  await expect(bar.locator('[data-subtitle-panel]')).toBeHidden();
  await bar.locator('[data-subtitles]').click();
  assert.equal(requests,initial);
  await expect(page.locator('video')).toHaveCount(1);
  await action();
  await expect(bar).toHaveCount(0);
  assert.equal(await page.locator('video').evaluate(v=>v.outerHTML),original);
  await action();
  await expect(bar).toBeVisible();
  await page.evaluate(()=>history.pushState(null,'','/video/other'));
  await expect(bar).toHaveCount(0);
  await expect(canvas).toHaveCount(0);
  await action();
  await expect(bar).toBeVisible();
  await page.locator('video').evaluate(v=>v.remove());
  await expect(bar).toHaveCount(0);
  await expect(canvas).toHaveCount(0);
});
