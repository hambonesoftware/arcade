import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (!['/arcade/games/burp-man/index.html', '/arcade/offline-return.js'].includes(path)) {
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
  await page.keyboard.down('w');
  await wait(() => window.__levelState.bossPosition[2] - window.__levelState.position[2] > -4);
  await page.keyboard.up('w');
  for (let i = 0; i < 3; i++) {
    await wait(() => window.__levelState.gas >= 30 && window.__levelState.bossCooldown <= 0);
    await page.keyboard.down('Space');
    await wait(() => window.__levelState.charge >= 0.65 && window.__levelState.bossOpen);
    await page.keyboard.up('Space');
    await wait(hp => window.__levelState.bossHP <= hp, 2-i);
  }
  await wait(() => window.__levelState.won);
  assert.equal((await state()).stage, 3);
  await page.locator('#continue').click();
  assert.equal(await page.locator('#overlay').isHidden(), true);
  assert.deepEqual(errors, []);
  console.log('PASS: boss defeated, victory screen, free play; no uncaught page errors');
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
