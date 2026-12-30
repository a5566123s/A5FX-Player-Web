import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';

test('local repeat switch preserves a paused silent MP4 through native fallback', async ({page,browserName})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  const player=page.locator('a5fx-player');
  await page.locator('#file').setInputFiles(resolve('public/sample.mp4'));
  await page.waitForFunction(()=>(document.querySelector('a5fx-player')?.video?.readyState || 0)>=2);
  const v=await page.evaluateHandle(()=>{
    const a=document.querySelector('a5fx-player')!;
    const v=a.video!;
    v.pause();
    v.currentTime=4;
    a.openSubtitleSettings();
    return v;
  });
  await expect.poll(()=>v.evaluate(v=>!v.seeking&&Math.abs(v.currentTime-4)<.1)).toBe(true);
  const box=player.locator('[data-loop]');
  await expect(box).not.toBeChecked();
  await box.check();
  await expect(player.locator('[data-loop-info]')).toHaveText('原生循环');
  if(browserName==='webkit') await expect(player.locator('[data-loop-info]')).toHaveAttribute('title',/.+/);
  await expect.poll(()=>page.evaluate(v=>v===document.querySelector('a5fx-player')!.video&&v.paused&&v.loop&&!v.error&&!v.seeking&&
    !v.srcObject&&v.readyState>=2&&Math.abs(v.currentTime-4)<.1,v)).toBe(true);
  await box.uncheck();
  expect(await v.evaluate(v=>v.loop)).toBe(false);
  await player.locator('#done').click();
  await page.evaluate(()=>document.querySelector('a5fx-player')!.play());
  await expect.poll(()=>v.evaluate(v=>v.currentTime)).toBeGreaterThan(4.15);
  await expect(player.locator('video')).toHaveCount(1);
  expect(errors).toEqual([]);
});
