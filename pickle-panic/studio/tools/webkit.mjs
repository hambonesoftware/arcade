import {webkit} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {server} from './serve.mjs';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
await mkdir(resolve(root,'evidence'),{recursive:true});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const errors=[],rows=[];let browser;
try{
 browser=await webkit.launch({headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/pickle-panic/studio/?lod=mobile`);
 await page.waitForFunction(()=>window.studio?.state.ready&&window.studio.state.lightingReady,{},{timeout:120000});
 await page.selectOption('#quality','mobile');
 for(const [width,height,label] of [[390,844,'webkit-portrait'],[844,390,'webkit-landscape']]){
  await page.setViewportSize({width,height});await page.evaluate(()=>window.studio.state.frames=[]);await page.waitForTimeout(6000);
  rows.push({...await page.evaluate(()=>window.studio.measurements()),label});
  await page.screenshot({path:resolve(root,'evidence',label+'.png')});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 }
 await page.evaluate(()=>window.studio.select('hero-pickle','indoor',25,'mobile'));
 await page.waitForTimeout(1000);await page.screenshot({path:resolve(root,'evidence/webkit-damage.png')});
 assert.deepEqual(errors,[]);
 await writeFile(resolve(root,'evidence/webkit.json'),JSON.stringify({engine:'Playwright WebKit, actual WebGL; desktop host, not physical iPhone Safari',rows,errors},null,2)+'\n');
 console.log('WebKit rendered portrait, landscape and geometric damage without page errors');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
