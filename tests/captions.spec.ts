import {test,expect} from '@playwright/test';

test('two players, on-demand SRT, delay, scale, invalid input and media replacement', async ({page})=>{
  const errors:string[]=[];
  const scripts:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().endsWith('a5fx-subtitles.js'))scripts.push(r.url())});
  await page.goto('/');
  await page.evaluate(()=>{
    document.body.innerHTML='<a5fx-player src="./sample.mp4" loop></a5fx-player><a5fx-player src="./sample.mp4" loop></a5fx-player>';
    for(const a of document.querySelectorAll('a5fx-player'))a.video!.muted=true;
  });
  const players=page.locator('a5fx-player');
  const a=players.first(),b=players.last();
  await a.locator('[data-start]').click();
  await b.locator('[data-start]').click();
  expect(scripts).toHaveLength(0);
  await page.evaluate(async()=>{
    await Promise.all([...document.querySelectorAll('a5fx-player')].map((el,i)=>el.loadSubtitle(
      new File(['1\n00:00:00,000 --> 00:00:15,000\n'+(i?'English':'中文测试')],i? 'b.srt':'a.srt')
    )));
  });
  expect(scripts).toHaveLength(1);
  const source=a.locator('[data-overlay=original]');
  const height=()=>source.evaluate((c:HTMLCanvasElement)=>{
    // The renderer resets the canvas while applying a new text scale.
    // Let expect.poll wait for the next bitmap before reading its pixels.
    if (!c.width || !c.height) return 0;
    const ctx=c.getContext('2d')!,d=ctx.getImageData(0,0,c.width,c.height).data;
    let first=c.height,last=-1;
    for(let i=3;i<d.length;i+=4)if(d[i]>40){const y=Math.floor(i/4/c.width);first=Math.min(first,y);last=y}
    return last-first+1;
  });
  await expect.poll(height).toBeGreaterThan(8);
  const before=await height();
  await a.locator('[data-subtitles]').click();
  await a.locator('#manageTrack').click();
  await a.locator('#delay').fill('250');
  await a.locator('#textScale').fill('150');
  await expect.poll(height).toBeGreaterThan(before*1.25);
  await expect.poll(()=>source.evaluate((c:HTMLCanvasElement)=>Math.round((Number(c.dataset.pts)-Number(c.dataset.time))*1000))).toBe(250);
  await a.locator('#ass').setInputFiles({name:'invalid.ass',mimeType:'text/plain',buffer:Buffer.from('not an ASS')});
  await expect(a.locator('#engineStatus')).toContainText('事件段');
  await expect(a.locator('#trackName')).toHaveText('a.srt');
  await a.locator('#removeTrack').click();
  await expect(a.locator('[data-overlay]')).toHaveCount(0);
  await expect(b.locator('[data-overlay=original]')).toBeVisible();
  await b.evaluate(el=>{el.setAttribute('src','./sample.mp4?second')});
  await expect(b.locator('[data-overlay]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('full offline script can render a subtitle without a separate module',async({page})=>{
  const calls:string[]=[];
  page.on('request',r=>{if(r.url().includes('a5fx-subtitles'))calls.push(r.url())});
  await page.route('**/full.html',route=>route.fulfill({contentType:'text/html',body:
    '<script src="a5fx-player.full.js"></script><a5fx-player src="sample.mp4"></a5fx-player>'}));
  await page.goto('/full.html');
  await page.locator('[data-start]').click();
  await page.evaluate(()=>document.querySelector('a5fx-player')!.loadSubtitle(new File(['00:00:00,000 --> 00:00:15,000\nHello'],'test.srt')));
  await expect(page.locator('[data-overlay=original]')).toBeVisible();
  expect(calls).toEqual([]);
});

test('holding next frame keeps the video and subtitle visible on a URL source',async({page})=>{
  await page.goto('/');
  const player=page.locator('a5fx-player');
  await player.locator('[data-start]').click();
  await page.evaluate(async()=>{
    const a=document.querySelector('a5fx-player')!;
    await a.loadSubtitle(new File(['00:00:00,000 --> 00:00:15,000\nHold'],'hold.srt'));
  });
  await expect(player.locator('[data-overlay=paired-video]')).toBeVisible();
  const next=player.locator('[data-frame="1"]');
  await next.hover();
  const probe=await page.evaluateHandle(()=>{
    const a=document.querySelector('a5fx-player')!, v=a.video!;
    const pair=['original','paired-video'].map(id=>a.shadowRoot!.querySelector<HTMLCanvasElement>('[data-overlay='+id+']')!);
    const result={hidden:0,steps:0,commits:0};
    v.addEventListener('seeking',()=>result.steps++);
    const obs=new MutationObserver(records=>{
      if(pair.some(layer=>layer.style.display==='none'))result.hidden++;
      if(v.paused&&records.some(m=>m.attributeName==='data-pts'))result.commits++;
    });
    for(const c of pair)obs.observe(c,{attributes:true,attributeFilter:['style','data-pts']});
    return result;
  });
  await page.mouse.down();
  try {
    await expect.poll(()=>probe.evaluate(result=>result.commits)).toBeGreaterThanOrEqual(4);
  } finally { await page.mouse.up(); }
  const result=await probe.jsonValue();
  expect(result.steps).toBeGreaterThanOrEqual(3);
  expect(result.hidden).toEqual(0);
});
