import assert from 'node:assert/strict';
import test from 'node:test';
import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { openChrome } from './browser.mjs';

const sample = '../public/sample.mp4';

async function openLocal(t) {
  const {ctx, page, action, worker} = await openChrome();
  t.after(() => ctx.close());
  const errors = [];
  const network = [];
  ctx.on('weberror', event => errors.push(event.error().message));
  ctx.on('request', request => {
    if (/^https?:/.test(request.url())) network.push(request.url());
  });
  await ctx.setOffline(true);
  const [local] = await Promise.all([ctx.waitForEvent('page', {timeout:8000}), action()]);
  await local.waitForURL(new URL('/local.html', worker.url()).href);
  local.setDefaultTimeout(8000);
  await expect(local.locator('#welcome')).toBeVisible();
  await local.evaluate(() => {
    const revoke = URL.revokeObjectURL.bind(URL);
    window.revoked = [];
    URL.revokeObjectURL = url => { window.revoked.push(url); revoke(url); };
  });
  return {ctx, local, page, action, errors, network};
}

async function pick(local, selector, file) {
  const [dialog] = await Promise.all([local.waitForEvent('filechooser'), local.locator(selector).click()]);
  await dialog.setFiles(file);
}

test('offline file picker, one video, views, frame step, theme and tab reuse', {timeout:45000}, async t => {
  const {local, page, action, errors, network, ctx} = await openLocal(t);
  const video = local.locator('video');
  const player = local.locator('a5fx-player');
  const current = () => video.evaluate(v => v.currentTime);
  const choose = mode => local.locator('[data-mode='+mode+']').click();
  const control = selector => player.locator(selector);
  const hasPicture = () => control('[data-dual]').evaluate(canvas => {
    if (!canvas.width || !canvas.height) return false;
    const pixels = canvas.getContext('2d').getImageData(0, Math.floor(canvas.height / 4), canvas.width, 1).data;
    return pixels.some((value, i) => i % 4 !== 3 && value > 70);
  });
  await expect(video).toHaveCount(0);
  await local.locator('#keys').click();
  await expect(local.locator('#shortcut')).not.toBeEmpty();
  await local.keyboard.press('Escape');
  await pick(local, '#welcome', sample);
  await expect.poll(current).toBeGreaterThan(0.2);
  await expect(local.locator('#details')).toContainText('1280 × 720');
  await expect(local.locator('#details')).toContainText('00:16');
  const src = await video.evaluate(v => { window.original = v; return v.currentSrc; });
  assert.match(src, /^blob:chrome-extension:\/\//);
  await local.keyboard.press('k');
  await expect(video).toHaveJSProperty('paused',true);
  const paused = await current();
  await expect(control('[data-controls]')).toHaveAttribute('data-precision','');
  await control('[data-frame="1"]').click();
  await expect.poll(current).toBeGreaterThan(paused);
  await choose('dual');
  await expect(control('[data-dual]')).toBeVisible();
  await expect.poll(hasPicture).toBe(true);
  await expect(local.locator('[data-mode=dual]')).toHaveAttribute('aria-pressed','true');
  await control('[data-subtitles]').click();
  await control('[data-view=top]').click();
  await expect(control('[data-viewport]')).toHaveAttribute('data-crop','top');
  await expect(local.locator('[data-mode=dual]')).toHaveAttribute('aria-pressed','false');
  await control('[data-view=bottom]').click();
  await expect(control('[data-viewport]')).toHaveAttribute('data-crop','bottom');
  await choose('sides');
  for (const mode of ['left','right','sides']) {
    await control('[data-view='+mode+']').click();
    await expect(control('[data-viewport]')).toHaveAttribute('data-vertical',mode);
  }
  await control('[data-subtitles]').click();
  await expect(local.locator('[data-mode=sides]')).toHaveAttribute('aria-pressed','true');
  await expect.poll(hasPicture).toBe(true);
  await choose('full');
  await expect(control('[data-dual]')).toBeHidden();
  const oldTheme = await local.locator('html').getAttribute('data-theme');
  await local.locator('#theme').click();
  await expect(player).not.toHaveAttribute('theme',oldTheme);
  await control('[data-web-fullscreen]').click();
  await expect(control('[data-screen]')).toHaveClass(/web-fullscreen/);
  assert.deepEqual(await control('[data-screen]').boundingBox(), {x:0,y:0,...local.viewportSize()});
  assert(await player.evaluate(host => host.shadowRoot.elementFromPoint(2,2)?.closest('[data-screen]') != null));
  await local.keyboard.press('Escape');
  await expect(control('[data-screen]')).not.toHaveClass(/web-fullscreen/);
  const time = await current();
  await page.bringToFront();
  await action();
  await expect.poll(() => local.evaluate(() => document.visibilityState)).toBe('visible');
  assert.equal(ctx.pages().length,2);
  assert.equal(await current(),time);
  assert(await video.evaluate(v => v === window.original));
  await expect(video).toHaveCount(1);
  await pick(local, '#open', sample);
  await expect.poll(() => video.evaluate(v => v.currentSrc)).not.toBe(src);
  await expect.poll(current).toBeGreaterThan(.1);
  assert.deepEqual(await local.evaluate(() => window.revoked), [src]);
  const next = await video.evaluate(v => v.currentSrc);
  await local.locator('#close').click();
  assert.deepEqual(await local.evaluate(() => window.revoked), [src,next]);
  await expect(video).toHaveCount(0);
  await expect(local.locator('#welcome')).toBeVisible();
  assert.equal(await local.evaluate(() => localStorage.length),1);
  assert.equal(await local.evaluate(() => localStorage.key(0)),'theme');
  assert.deepEqual({errors,network},{errors:[],network:[]});
});

test('invalid files, drag and drop, long filenames and recovery', {timeout:35000}, async t => {
  const {local,errors,network} = await openLocal(t);
  const video = local.locator('video');
  const input = local.locator('#file');
  await input.setInputFiles({name:'empty.mp4',mimeType:'video/mp4',buffer:Buffer.alloc(0)});
  await expect(local.locator('#message')).toContainText('文件为空');
  await input.setInputFiles({name:'bad.mp4',mimeType:'video/mp4',buffer:Buffer.from('not media')});
  await expect(local.locator('#message')).toContainText('无法解码');
  await expect(local.locator('#welcome')).toBeVisible();
  const file = await readFile(sample);
  const name = '<img src=x> ' + '字幕观赏'.repeat(15) + '.mp4';
  const transfer = await local.evaluateHandle(({name,base64}) => {
    const data = new DataTransfer();
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    data.items.add(new File([bytes],name,{type:'video/mp4'}));
    return data;
  },{name,base64:file.toString('base64')});
  await local.dispatchEvent('body','dragover',{dataTransfer:transfer});
  await expect(local.locator('#drop')).toBeVisible();
  await local.dispatchEvent('body','drop',{dataTransfer:transfer});
  await transfer.dispose();
  await expect(local.locator('#drop')).toBeHidden();
  await expect(local.locator('#name')).toHaveText(name);
  await expect(local.locator('#name img')).toHaveCount(0);
  await expect.poll(() => video.evaluate(v => v.videoWidth)).toBe(1280);
  await input.setInputFiles({name:'not-video.txt',mimeType:'text/plain',buffer:Buffer.from('invalid')});
  await expect(local.locator('#message')).toContainText('请选择视频文件');
  await expect(local.locator('#name')).toHaveText(name);
  for (const width of [320,390,768,1024,1440]) {
    await local.setViewportSize({width,height:850});
    assert(await local.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at '+width);
  }
  await local.locator('#close').click();
  await expect(video).toHaveCount(0);
  const [dialog] = await Promise.all([local.waitForEvent('filechooser'),local.keyboard.press('o')]);
  await dialog.setFiles(sample);
  await expect.poll(() => video.evaluate(v => v.videoWidth)).toBe(1280);
  assert.deepEqual({errors,network},{errors:[],network:[]});
});
