import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const sample = resolve('public/sample.mp4');
const currentTime = (page: Page) => page.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime);
const pause = async (page: Page) => {
  await expect.poll(() => currentTime(page)).toBeGreaterThan(0);
  await page.locator('video').evaluate((v: HTMLVideoElement) => v.pause());
  await expect(page.locator('[data-controls]')).toHaveAttribute('data-precision', '');
};

test('all seven views share one video and remember zoom for each axis', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-start]').click();
  await pause(page);
  const video = await page.locator('video').elementHandle();
  const viewport = page.locator('[data-viewport]');
  const canvas = page.locator('[data-dual]');
  await page.locator('[data-subtitles]').click();
  for (const view of ['top', 'bottom', 'dual']) {
    await page.locator('[data-view=' + view + ']').click();
    if (view === 'dual') await expect(canvas).toBeVisible();
    else await expect(viewport).toHaveAttribute('data-crop', view);
  }
  await page.locator('[data-zoom-in]').click();
  await expect(page.locator('[data-zoom-value]')).toHaveText('1.4×');
  await page.locator('[data-axis=vertical]').click();
  await expect(page.locator('[data-zoom-value]')).toHaveText('1.1×');
  for (const view of ['left', 'right', 'sides']) {
    await page.locator('[data-view=' + view + ']').click();
    await expect(viewport).toHaveAttribute('data-vertical', view);
    await expect(canvas).toBeVisible();
    await expect.poll(() => canvas.evaluate((c: HTMLCanvasElement) =>
      c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((x, i) => i % 4 !== 3 && x > 80)
    )).toBe(true);
  }
  await page.locator('[data-axis=horizontal]').click();
  await expect(page.locator('[data-zoom-value]')).toHaveText('1.4×');
  await page.locator('[data-view=full]').click();
  await expect(canvas).toBeHidden();
  await expect(canvas).toHaveJSProperty('width', 0);
  await expect(page.locator('video')).toHaveCount(1);
  expect(await video!.evaluate(v => v.isConnected)).toBe(true);
});

test('frame hold repeats then stops on release, theme preserves playback position', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-mode=dual]').click();
  await pause(page);
  const milliseconds = page.locator('[data-ms]');
  await expect(milliseconds).toBeVisible();
  const pointerColor = await page.locator('.screen-pointer').evaluate(el => getComputedStyle(el, '::before').borderTopColor);
  await expect(milliseconds).toHaveCSS('color', pointerColor);
  const next = page.locator('[data-frame="1"]');
  const first = await currentTime(page);
  await next.click();
  await expect.poll(() => currentTime(page)).toBeGreaterThan(first);
  const before = await currentTime(page);
  await next.hover();
  await page.mouse.down();
  await expect.poll(() => currentTime(page)).toBeGreaterThan(before + 0.1);
  await page.mouse.up();
  const after = await currentTime(page);
  await page.locator('#theme').click();
  await expect(page.locator('.player')).toHaveAttribute('data-theme', 'light');
  const secondsColor = await page.locator('[data-elapsed]').evaluate(el => getComputedStyle(el).color);
  await expect(milliseconds).toHaveCSS('color', secondsColor);
  expect(secondsColor).not.toBe(pointerColor);
  await expect(page.locator('[data-time]')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.waitForTimeout(250);
  expect(await currentTime(page)).toEqual(after);
  await expect(page.locator('video')).toHaveJSProperty('paused', true);
});

test('offline page, local playback, URL cleanup and embed snippet', async ({ page }) => {
  const traffic: string[] = [];
  page.on('request', request => { if (/^https?:/.test(request.url())) traffic.push(request.url()); });
  await page.goto(pathToFileURL(resolve('standalone/index.html')).href);
  await page.locator('#file').setInputFiles(sample);
  await pause(page);
  const url = await page.locator('video').evaluate((v: HTMLVideoElement) => v.src);
  expect(url).toMatch(/^blob:/);
  await page.locator('#restore').click();
  await expect(page.locator('[data-start]')).toBeVisible();
  expect(await page.evaluate(url => fetch(url).then(() => true, () => false), url)).toBe(false);
  await page.locator('#embed').click();
  await expect(page.locator('dialog code')).toContainText('<a5fx-player');
  await page.keyboard.press('Escape');
  await page.locator('[data-mode=sides]').click();
  await expect.poll(() => currentTime(page)).toBeGreaterThan(8);
  await expect(page.locator('[data-dual]')).toBeVisible();
  expect(traffic).toEqual([]);
});

test('source selection prefers supported AV1 and recovers to the primary file', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    document.querySelector('a5fx-player')!.setAttribute('src-av1', './poster.jpg');
  });
  const canPlay = await page.locator('video').evaluate((v: HTMLVideoElement) =>
    v.canPlayType('video/mp4; codecs="av01.0.08M.08"'));
  const chosen = await page.evaluate(async () => {
    const player = document.querySelector('a5fx-player')!;
    const playback = player.play();
    const initial = player.video!.getAttribute('src');
    await playback;
    return initial;
  });
  expect(chosen).toBe(canPlay ? './poster.jpg' : './sample.mp4');
  await pause(page);
  await expect(page.locator('[data-codec]')).toHaveValue('h264');
  await expect(page.locator('video')).toHaveJSProperty('videoWidth', 1280);
});

test.describe('compact layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  test('touch controls, portrait comparison and landscape web fullscreen fit', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-mode=sides]').tap();
    await expect.poll(() => currentTime(page)).toBeGreaterThan(8);
    const viewport = page.locator('[data-viewport]');
    await viewport.tap();
    await expect(page.locator('video')).toHaveJSProperty('paused', true);
    const canvas = page.locator('[data-dual]');
    await expect(canvas).toBeVisible();
    const box = (await canvas.boundingBox())!;
    expect(box.width).toBeGreaterThan(330);
    expect(box.height).toBeGreaterThan(box.width);
    const swipe = { pointerType: 'touch', pointerId: 23, isPrimary: true, clientY: 100 };
    await viewport.dispatchEvent('pointerdown', { ...swipe, clientX: 160 });
    await viewport.dispatchEvent('pointermove', { ...swipe, clientX: 70 });
    await expect(page.locator('[data-swipe-hint]')).toBeVisible();
    await viewport.dispatchEvent('pointerup', { ...swipe, clientX: 70 });
    await expect.poll(() => currentTime(page)).toBeLessThan(7);
    await page.locator('[data-web-fullscreen]').tap();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator('.web-fullscreen')).toBeVisible();
    await expect.poll(() => canvas.evaluate(c => c.clientWidth)).toBeLessThan(300);
    await expect(page.locator('video')).toHaveCount(1);
    await page.locator('[data-web-fullscreen]').tap();
    await expect(page.locator('.web-fullscreen')).toHaveCount(0);
  });
});

test('ES module embeds in a bare page and changes rendition without losing the paused time', async ({ page }) => {
  await page.route('**/module.mjs', route => route.fulfill({
    path: resolve('dist/a5fx-player.mjs'), contentType: 'text/javascript',
  }));
  await page.route('**/embed.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<script type="module" src="./module.mjs"></script><a5fx-player src="./sample.mp4" src-4m="./sample.mp4?high"></a5fx-player>',
  }));
  await page.goto('/embed.html');
  await page.locator('[data-start]').click();
  await pause(page);
  await page.locator('video').evaluate((v: HTMLVideoElement) => { v.currentTime = 6; });
  await page.locator('[data-quality]').selectOption('4');
  await expect.poll(() => currentTime(page)).toBeCloseTo(6, 1);
  await expect(page.locator('video')).toHaveAttribute('src', './sample.mp4?high');
  await expect(page.locator('video')).toHaveJSProperty('paused', true);
  await page.locator('[data-help]').click();
  await expect(page.locator('.screen-guide')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.screen-guide')).toBeHidden();
});
