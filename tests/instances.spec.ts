import { expect, test } from '@playwright/test';

async function addPlayers(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.evaluate(() => {
    document.body.innerHTML =
      '<a5fx-player src="/sample.mp4"></a5fx-player>' +
      '<a5fx-player src="/sample.mp4"></a5fx-player>';
  });

  const players = page.locator('a5fx-player');
  await expect(players).toHaveCount(2);
  return players;
}

test('players stay independent and web fullscreen exits with Escape', async ({ page }) => {
  const players = await addPlayers(page);
  const firstVideo = players.nth(0).locator('[data-video]');
  const secondVideo = players.nth(1).locator('[data-video]');

  for (const video of [firstVideo, secondVideo]) {
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => ({
      currentSrc: element.currentSrc,
      readyState: element.readyState,
    }))).toEqual({ currentSrc: '', readyState: 0 });
  }

  await players.nth(0).locator('[data-start]').click();
  await expect.poll(() => firstVideo.evaluate((video: HTMLVideoElement) => !video.paused)).toBe(true);
  await players.nth(1).locator('[data-start]').click();
  await expect.poll(() => secondVideo.evaluate((video: HTMLVideoElement) => !video.paused)).toBe(true);

  await players.nth(0).locator('[data-toggle-play]').click();
  await expect.poll(() => firstVideo.evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
  await players.nth(1).locator('[data-toggle-play]').click();
  await expect.poll(() => secondVideo.evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);

  await secondVideo.press('k');
  await expect.poll(() => secondVideo.evaluate((video: HTMLVideoElement) => !video.paused)).toBe(true);
  await expect(firstVideo).toHaveJSProperty('paused', true);

  const second = players.nth(1);
  await second.locator('[data-web-fullscreen]').click();
  await expect(second.locator('[data-screen].web-fullscreen')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(second.locator('[data-screen].web-fullscreen')).toHaveCount(0);
});

test('removing a playing player releases its video source and preserves the other player', async ({ page }) => {
  const players = await addPlayers(page);
  const removedPlayer = players.nth(0);
  const retainedVideo = await removedPlayer.locator('[data-video]').evaluateHandle(
    (video: HTMLVideoElement) => video,
  );

  await removedPlayer.locator('[data-start]').click();
  await expect.poll(() => retainedVideo.evaluate((video: HTMLVideoElement) => !video.paused)).toBe(true);
  await removedPlayer.evaluate((player) => player.remove());

  await expect.poll(() => retainedVideo.evaluate((video: HTMLVideoElement) => video.getAttribute('src'))).toBeNull();
  // WebKit keeps the last currentSrc string even after native load() empties a video.
  await expect.poll(() => retainedVideo.evaluate(video => ({
    paused: video.paused, empty: video.networkState === video.NETWORK_EMPTY,
    unloaded: video.readyState === video.HAVE_NOTHING, buffered: video.buffered.length,
  }))).toEqual({ paused: true, empty: true, unloaded: true, buffered: 0 });

  await expect(players).toHaveCount(1);
  const remainingPlayer = players.first();
  const remainingVideo = remainingPlayer.locator('[data-video]');
  await remainingPlayer.locator('[data-start]').click();
  await expect.poll(() => remainingVideo.evaluate((video: HTMLVideoElement) => !video.paused)).toBe(true);
  await retainedVideo.dispose();
});
