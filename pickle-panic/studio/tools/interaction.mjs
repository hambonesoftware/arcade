import {chromium} from 'playwright';
import {server} from './serve.mjs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({headless:true,channel:'chrome'}).catch(()=>chromium.launch({headless:true}));
 const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'allow'});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const base=`http://127.0.0.1:${server.address().port}/pickle-panic/studio/`;
 await page.goto(base);await page.waitForFunction(()=>window.studio?.state.ready&&window.studio.state.lightingReady);
 for(const display of ['wireframe','normal','clay','baseColor','roughness','normalMap','aoMap']){
  await page.selectOption('#display',display);await page.waitForTimeout(400);
  const n=await page.evaluate(()=>({t:window.studio.renderer.info.render.triangles,l:window.studio.renderer.info.render.lines}));
  assert.ok(display==='wireframe'?n.l>500:n.t>500,'Inspector mode must retain actual geometry: '+display);
  if(['wireframe','roughness','normalMap'].includes(display))await page.screenshot({path:resolve(root,'evidence/hero-'+display+'.png')});
 }
 await page.selectOption('#display','beauty');
 for(const lod of ['distant','mobile','desktop']){
  await page.selectOption('#lod',lod);await page.waitForFunction(lod=>window.studio.state.ready&&window.studio.state.lod===lod,lod);
 }
 // Verify offline caching also works when a parent Arcade worker already controls the page.
 await page.evaluate(async()=>{await navigator.serviceWorker.register('../../sw.js',{scope:'../../'});});
  await page.waitForFunction(url=>navigator.serviceWorker.controller?.scriptURL===url,new URL('../../sw.js',base).href,{timeout:30000});
 await page.getByRole('button',{name:'Download lab for offline use'}).click();
 await page.waitForFunction(()=>document.getElementById('offlineStatus').textContent.includes('Ready offline'),{},{timeout:180000});
 assert.ok((await page.evaluate(()=>navigator.serviceWorker.controller.scriptURL)).endsWith('/studio/sw.js'));
 await context.setOffline(true);await page.goto(base+'review.html');await page.waitForFunction(()=>document.querySelectorAll('#performance tr').length>0);
 assert.deepEqual(errors,[]);console.log('All material/texture modes, LODs, parent-worker takeover and offline evidence review passed');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
