import {chromium,webkit} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {server} from './serve.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),out=resolve(root,'evidence');
await mkdir(out,{recursive:true});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}/pickle-panic/studio/`;
const quick=process.argv.includes('--quick'),rows=[],errors=[];
let browser;
async function ready(page){await page.waitForFunction(()=>window.studio?.state.ready&&window.studio.state.lightingReady,{},{timeout:120000});await page.waitForTimeout(700);}
async function shot(page,name){await page.screenshot({path:resolve(out,name+'.png'),fullPage:false});console.log('Captured',name);}
async function sample(page,label){await page.evaluate(()=>window.studio.state.frames=[]);await page.waitForTimeout(quick?2000:6000);const row=await page.evaluate(()=>window.studio.measurements());row.label=label;rows.push(row);return row;}
try{
 browser=await chromium.launch({headless:true,channel:'chrome'}).catch(()=>chromium.launch({headless:true}));
 const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push('HTTP '+r.status()+' '+r.url());});
 await page.goto(base);await ready(page);await page.selectOption('#quality','high');await sample(page,'Desktop hero / neutral studio');await shot(page,'hero-studio-desktop');
 if(!quick){
  for(const light of ['daylight','overcast','golden','indoor']){
   await page.evaluate(l=>window.studio.select('hero-pickle',l),light);await ready(page);await sample(page,'Desktop hero / '+light);await shot(page,'hero-'+light);
  }
  await page.evaluate(()=>window.studio.select('hero-pickle','studio'));await ready(page);
  for(const light of ['studio','golden','indoor']){
   await page.evaluate(async light=>{
    document.body.classList.add('clean');
    await window.studio.select('hero-pickle',light,100,'desktop');
   },light);
   await page.waitForTimeout(500);
   await page.evaluate(()=>{document.getElementById('resetCamera').click();const s=window.studio;s.controls.target.y=.33;s.camera.position.lerp(s.controls.target,.22);s.controls.update();});
   await page.waitForTimeout(1000);await shot(page,'hero-closeup-'+light);
  }
  await page.evaluate(()=>document.body.classList.remove('clean'));
  await page.evaluate(()=>window.studio.select('hero-pickle','studio'));await ready(page);
  for(const [i,angle] of [0,Math.PI/2,Math.PI].entries()){await page.evaluate(a=>window.studio.view(a),angle);await page.waitForTimeout(800);await shot(page,'hero-angle-'+i);}
  for(const damage of [75,50,25,0]){await page.evaluate(d=>window.studio.select('hero-pickle','studio',d),damage);await ready(page);await shot(page,'hero-integrity-'+damage);}
  for(const asset of ['wooden_crate_01','planter_pot_clay','metal_trash_can','boulder_01','potted_plant_02','contact-sheet']){
   await page.evaluate(a=>window.studio.select(a,'studio',100),asset);await ready(page);await sample(page,'Desktop '+asset);await shot(page,asset);
  }
  await page.evaluate(()=>window.studio.select('hero-pickle','studio',100));await ready(page);
  for(const display of ['wireframe','roughness','normalMap']){
   await page.selectOption('#display',display);await page.waitForTimeout(300);
   const count=await page.evaluate(()=>({triangles:window.studio.renderer.info.render.triangles,lines:window.studio.renderer.info.render.lines}));
   assert.ok(display==='wireframe'?count.lines>500:count.triangles>500,'Inspector mode lost the model: '+display);
   await shot(page,'hero-'+display);
  }
  await page.selectOption('#display','beauty');await page.check('#ao');await sample(page,'Desktop hero / optional SSAO');await shot(page,'hero-ssao');await page.uncheck('#ao');
  for(const [width,height,name] of [[390,844,'mobile-portrait'],[844,390,'mobile-landscape']]){
   await page.setViewportSize({width,height});await page.evaluate(()=>window.studio.select('hero-pickle','studio',100,'mobile'));await ready(page);
   await page.selectOption('#quality','mobile');await shot(page,name);await sample(page,'Chromium mobile viewport '+name);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false,'Horizontal overflow '+name);
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Download lab for offline use'}).click();
  await page.waitForFunction(()=>document.getElementById('offlineStatus').textContent.includes('Ready offline'),{},{timeout:180000});
  await page.context().setOffline(true);await page.reload();await ready(page);await shot(page,'offline-mobile');
  await page.context().setOffline(false);
 }
 assert.deepEqual(errors,[],'Browser failures');
 await writeFile(resolve(out,'performance.json'),JSON.stringify({capturedAt:new Date().toISOString(),note:'Real browser WebGL measurements on the recorded host GPU. Mobile viewport emulation is not an iPhone hardware benchmark. Screenshots include actual rasterized GLB models. No mocked renderer.',measurements:rows,errors},null,2)+'\n');
 console.log(JSON.stringify(rows.map(r=>({label:r.label,fps:r.fps,gpu:r.gpu})),null,2));
}finally{await browser?.close();await new Promise(r=>server.close(r));}
