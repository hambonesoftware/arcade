// Use the real game loop. Playwright fixture controls the run and frame timing
// for repeatable captures without shipping a debug or cheat interface.
import {chromium,webkit} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {server} from '../studio/tools/serve.mjs';
import assert from 'node:assert/strict';
const wk=process.argv.includes('--webkit');
const dir='docs/'+(wk?'webkit':'chrome');
await mkdir(dir,{recursive:true});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=wk?await webkit.launch():await chromium.launch({channel:'chrome'});
const errors=[],results=[];
try{
 const page=await browser.newPage({viewport:{width:1200,height:750},hasTouch:wk,isMobile:wk});
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
 page.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,500))});
 await page.route('**/game.js',async route=>{
  const response=await route.fetch();
  const code=(await response.text()).replace('function loop(now){','function loop(now){if(window.freeze){renderer.render(state,0,"paused");requestAnimationFrame(loop);return;}')+`
  import {TYPES} from './core.js';
  window.shot=(d,size,health,objects)=>{
   window.freeze=true;start();resize();
   Object.assign(state,{distance:d,size,health,peak:size,next:d+55,speed:12+d*.012,objects:objects.map(([i,x,z])=>({...TYPES[i],x,z,seed:.65}))});
   updateHUD();renderer.render(state,1,'play');
  };
  window.step=(dt)=>{window.freeze=false;last=performance.now()-1000*dt;loop(performance.now());window.freeze=true;};
  `;
  await route.fulfill({response,body:code.replace('renderer.render(state,dt,mode);requestAnimationFrame(loop);','renderer.render(state,dt,mode);if(!window.manual)requestAnimationFrame(loop);')});
 });
 await page.goto('http://127.0.0.1:'+server.address().port+'/arcade/games/pickle-panic/'+(wk?'?quality=mobile':''));
 await page.waitForSelector('#world[data-renderer="webgl2"]',{timeout:120000});
 const save=async name=>{await page.waitForTimeout(600);await page.screenshot({path:dir+'/'+name+'.png'});console.log(name)};
 const shot=(...args)=>page.evaluate(args=>window.shot(...args),args);
 const garden=[0,.68,100,[[0,0,4],[1,-3.9,7],[3,3.9,7],[2,0,14],[4,7,14],[0,-4,16],[0,4,22],[1,0,27]]];
 for(const [width,height] of (wk?[[390,844],[844,390]]:[[1200,750],[390,844],[844,390]])){
  await page.setViewportSize({width,height});await page.waitForTimeout(250);
  await shot(...garden);
  await save('garden-'+width);
  const perf=await page.evaluate(async()=>{
   window.freeze=false;
   let frames=0,start=performance.now();
   while(performance.now()-start<4500){
    await new Promise(requestAnimationFrame);frames++;
   }
   window.freeze=true;
   const c=document.getElementById('world'),gl=c.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
   return {frames,seconds:(performance.now()-start)/1000,buffer:[c.width,c.height],gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};
  });
  results.push({width,height,...perf,fps:+(perf.frames/perf.seconds).toFixed(1)});
  console.log(results.at(-1));
 }
 if(!wk){
  await page.setViewportSize({width:1200,height:750});await page.waitForTimeout(250);
  await shot(219,1.45,75,[[6,-4,9],[3,0,6],[2,4,8],[5,6,19],[1,-1,16]]);
  await save('suburban');
  await shot(480,2.3,50,[[7,6,15],[4,0,10],[8,-6,18],[3,4,6]]);
  await save('farm');
  await shot(750,4.5,25,[[9,-6,17],[4,5,12],[8,6,29]]);
  await save('valley');
  await page.evaluate(()=>window.manual=true);
  for(const [type,name,size] of [[0,'pot',.68],[1,'crate',1],[6,'car',4.2],[9,'tower',10]]){
   await shot(30,size,100,[[type,0,.5]]);
   for(const n of [1,5,12]){
    await page.evaluate(n=>{for(let i=0;i<n;i++)window.step(.033)},n);
    await save(name+'-'+n);
   }
  }
  await shot(50,.68,20,[[5,0,.4]]);
  await page.evaluate(()=>{for(let i=0;i<6;i++)window.step(.03)});
  await save('fragmentation');
  await page.evaluate(()=>{
   window.shot(50,.68,20,[[0,0,.4],[5,0,2]]);
   for(let i=0;i<42;i++)window.step(.033);
  });
  await page.fill('#initials','abc');
  await page.click('#entry button');
  await page.waitForSelector('#saved');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('hambone-pickle-panic-scores-v1'))[0].name),'ABC');
  await page.click('#retry');
  assert.equal(await page.locator('#health').textContent(),'100%');
  await page.goto('http://127.0.0.1:'+server.address().port+'/arcade/games/pickle-panic/?quality=classic');
  await page.waitForSelector('#world[data-renderer="classic"]');
  assert.match(await page.locator('#menuBoard').innerText(),/ABC/);
  await page.click('#start');
  await page.waitForFunction(()=>parseInt(document.querySelector('#distance').innerText)>1);
  console.log('Verified initials, persistent scores, restart and classic fallback');
 }
 assert.deepEqual(errors,[]);
 await writeFile(dir+'/performance.json',JSON.stringify(results,null,2)+'\n');
}finally{await browser.close();server.closeAllConnections();server.close()}


