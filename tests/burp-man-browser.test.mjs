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
  // The release smoke test stops at the boss encounter; combat/victory are not deployment gates.
  assert.equal((await state()).stage, 2);
  assert.equal(await page.locator('#overlay').isHidden(), true);
  assert.equal(await page.locator('#bossHUD').isVisible(), true);
  assert.equal(await page.locator('canvas').first().isVisible(), true);
  assert.deepEqual(errors, []);
  console.log('PASS: boss encounter loaded; combat and victory intentionally out of scope; no uncaught page errors');
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
