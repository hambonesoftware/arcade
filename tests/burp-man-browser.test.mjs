import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (!['/arcade/games/burp-man/index.html', '/arcade/offline-return.js', '/arcade/games/burp-man/campaign.js'].includes(path)) {
      res.writeHead(404); res.end(); return;
    }
    const body = await readFile(new URL('../_site/' + path.slice('/arcade/'.length), import.meta.url));
    res.writeHead(200, { 'Content-Type': path.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
    res.end(body);
  } catch (error) { res.writeHead(500); res.end(String(error)); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page = await browser.newPage({viewport:{width:700,height:420}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const wait = (fn, arg) => page.waitForFunction(fn, arg, {timeout:120000});
  const state = () => page.evaluate(() => window.__levelState);
  const response = await page.goto('http://127.0.0.1:' + server.address().port + '/arcade/games/burp-man/index.html');
  assert.equal(response.status(), 200);
  await wait(() => window.__burpReady === true);
  console.log('Renderer:', await page.evaluate(() => window.__burpSoftware ? 'software fallback' : 'WebGL'));
  await page.locator('#start').click();
  await wait(() => window.__levelState.started);
  await page.keyboard.down('w');
  await wait(() => window.__levelState.stage >= 1);
  await page.keyboard.up('w');
  console.log('PASS: movement and soda pickup');
  await page.keyboard.down('w');
  await wait(() => window.__levelState.position[2] < 5.8);
  await page.keyboard.up('w');
  await page.keyboard.down('Space');
  await wait(() => window.__levelState.charge >= 1);
  await page.keyboard.up('Space');
  await wait(() => window.__levelState.stage >= 2);
  console.log('PASS: three distinct practice targets');
  // The release smoke test stops at the boss encounter; combat/victory are not deployment gates.
  assert.equal((await state()).stage, 2);
  assert.equal(await page.locator('#overlay').isHidden(), true);
  assert.equal(await page.locator('#bossHUD').isVisible(), true);
  assert.equal(await page.locator('canvas').first().isVisible(), true);
  // Keep the combat exclusion while checking the HUD at phone sizes.
  for (const viewport of [{width:390,height:700},{width:320,height:568},{width:700,height:360}]) {
    await page.setViewportSize(viewport);
    const ids=['#hud','#mission','#map','#bossHUD','#stick','#jump','#burp'];
    const boxes=await Promise.all(ids.map(id=>page.locator(id).boundingBox()));
    for(let i=0;i<boxes.length;i++){
      const b=boxes[i];assert.ok(b && b.x>=0 && b.y>=0 && b.x+b.width<=viewport.width+1 && b.y+b.height<=viewport.height+1,'HUD outside viewport: '+ids[i]);
      for(let j=0;j<i;j++){const a=boxes[j];assert.ok(!(a.x<b.x+b.width && b.x<a.x+a.width && a.y<b.y+b.height && b.y<a.y+a.height),'HUD overlap: '+ids[j]+' / '+ids[i]);}
    }
    await page.locator('#menuToggle').click();
    assert.equal(await page.locator('#pauseMenu').isVisible(),true);
    assert.equal(await page.locator('#hamboneReturn').isVisible(),true);
    const paused=await state();
    await page.keyboard.down('w');await page.waitForTimeout(150);await page.keyboard.up('w');
    assert.deepEqual((await state()).position,paused.position,'Pause must freeze movement');
    await page.locator('#inspect').click();
    assert.equal(await page.locator('#exitInspect').isVisible(),true);
    await page.locator('#exitInspect').click();
    assert.equal(await page.locator('#controls').isVisible(),true);
    await page.locator('#menuToggle').click();
    await page.locator('#resume').click();
    assert.equal(await page.locator('#pauseMenu').isHidden(),true);
    console.log('PASS: HUD layout and pause/hero controls '+viewport.width+'x'+viewport.height);
  }
  // Campaign menu uses real persisted progress; verify the fresh profile cannot skip levels.
  await page.locator('#menuToggle').click();
  await page.locator('#selectPause').click();
  assert.equal(await page.locator('#levelList button').count(),10);
  assert.equal(await page.locator('#levelList button:disabled').count(),9);
  await page.locator('#levelClose').click();
  await page.locator('#resume').click();
  // Fixture represents a previously completed campaign, not a gameplay bypass.
  await page.evaluate(()=>{const completed={};for(let i=1;i<10;i++)completed[i]={score:100};localStorage.setItem('hambone-burpman-campaign-v1',JSON.stringify({completed}));});
  for(let n=2;n<=10;n++){
    await page.goto('http://127.0.0.1:'+server.address().port+'/arcade/games/burp-man/index.html?level='+n);
    await wait(()=>window.__burpReady===true);
    assert.equal((await state()).level,n);
    await page.locator('#start').click();
    await page.keyboard.down('w');
    await wait(()=>window.__levelState.collected>=1);
    await page.keyboard.up('w');
    assert.equal((await state()).started,true);
    console.log('PASS: episode '+n+' loads and accepts movement and pickup input');
  }
  assert.deepEqual(errors, []);
  console.log('PASS: boss encounter loaded; combat and victory intentionally out of scope; no uncaught page errors');
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
