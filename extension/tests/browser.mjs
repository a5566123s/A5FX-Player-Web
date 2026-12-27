import {chromium,expect} from '@playwright/test';
import {resolve} from 'node:path';

export const extensionDir = resolve(process.env.A5FX_EXTENSION_DIR || 'dist');

export async function openChrome() {
  const ctx = await chromium.launchPersistentContext('', {
    channel:'chromium', headless:true, viewport:{width:1480,height:995}, locale:'zh-CN',
    args:['--mute-audio','--enable-unsafe-extension-debugging','--disable-extensions-except='+extensionDir,'--load-extension='+extensionDir]
  });
  try {
    const page = ctx.pages()[0] || await ctx.newPage();
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker',{timeout:8000});
    // CDP can see the worker before Chrome has registered its action listener.
    await expect.poll(() => worker.evaluate(() => chrome.action.onClicked.hasListeners())).toBe(true);
    const id = new URL(worker.url()).host;
    const browserSession = await ctx.browser().newBrowserCDPSession();
    const {targetInfos} = await browserSession.send("Target.getTargets",{filter:[{type:"tab"}]});
    if (targetInfos.length !== 1) throw new Error("Expected one tab in isolated test profile");
    const {targetId} = targetInfos[0];
    const action = () => browserSession.send('Extensions.triggerAction',{id,targetId});
    page.setDefaultTimeout(12000);
    return {ctx,page,worker,action};
  } catch(error) { await ctx.close(); throw error; }
}
