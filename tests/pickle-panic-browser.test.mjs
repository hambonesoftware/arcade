import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const root=resolve('_site');
const server=createServer(async(req,res)=>{
 try{
  let path=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/arcade\//,'');
  if(path.endsWith('/'))path+='index.html';
  const file=resolve(root,path);if(!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
  const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'}[extname(file)]||'application/octet-stream';
  res.writeHead(200,{'Content-Type':type});res.end(await readFile(file));
 }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&/pickle-panic\//.test(r.url()))errors.push('HTTP '+r.status()+' '+r.url());});
 // Pin obstacle lanes only. Three.js needs distinct random UUIDs for texture caching.
 await page.route('**/pickle-panic/core.js',async route=>{
  const response=await route.fetch();
  await route.fulfill({response,body:(await response.text()).replace('rng=Math.random','rng=()=>.5')});
 });
 await page.goto('http://127.0.0.1:'+server.address().port+'/arcade/games/pickle-panic/');

 async function assertCompactHud(width,height){
  await page.setViewportSize({width,height});
  await page.waitForFunction(()=>document.querySelector('#world').clientWidth===innerWidth);
  const layout=await page.evaluate(()=>{
   const box=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};
   return {viewport:{w:innerWidth,h:innerHeight},hud:box(document.querySelector('#hud')),cards:[...document.querySelectorAll('#hud .stat')].map(el=>({rect:box(el),overflow:[...el.querySelectorAll('.small')].some(label=>label.scrollWidth>label.clientWidth+1)})),left:box(document.querySelector('#left')),right:box(document.querySelector('#right')),back:document.querySelector('#hamboneReturn')?box(document.querySelector('#hamboneReturn')):null};
  });
  const overlap=(a,b)=>a.x<b.right&&a.right>b.x&&a.y<b.bottom&&a.bottom>b.y;
  assert.ok(layout.hud.h<=120,'HUD must never fill the game viewport: '+JSON.stringify(layout));
  for(const {rect,overflow} of layout.cards){
   assert.ok(rect.h<=100&&rect.bottom<height*.38,'HUD card covers the playable area');
   assert.ok(rect.x>=0&&rect.right<=width+1,'HUD card outside viewport');
   assert.equal(overflow,false,'HUD labels must fit at '+width+'px');
  }
  assert.ok(layout.left.y>layout.hud.bottom&&layout.right.y>layout.hud.bottom,'Steering controls overlap HUD');
  if(layout.back){assert.ok(!overlap(layout.back,layout.left)&&!overlap(layout.back,layout.right),'Arcade link overlaps steering');assert.ok(!overlap(layout.back,layout.hud),'Arcade link overlaps HUD');}
 }
 await page.waitForSelector('#world[data-renderer="webgl2"]',{timeout:90000});
 await page.getByRole('button',{name:"LET'S ROLL!"}).click();
 await assertCompactHud(390,844);
 if(process.env.PICKLE_CAPTURE)await page.screenshot({path:'pickle-play.png'});
 assert.equal(await page.locator('#speed').isVisible(),true);
 assert.equal(await page.locator('#world').evaluate(c=>c.dataset.renderer==='webgl2'&&
   !!c.getContext('webgl2')&&Number(c.dataset.triangles)>10000),true);
 await page.waitForFunction(()=>Number(document.querySelector('#score').textContent.replace(/,/g,''))>0,{},{timeout:30000});
 assert.ok(parseFloat(await page.locator('#size').textContent())>.68);
 await page.getByRole('button',{name:'Pause',exact:true}).click();
 const distance=await page.locator('#distance').textContent();await page.waitForTimeout(250);assert.equal(await page.locator('#distance').textContent(),distance);
 await page.getByRole('button',{name:'Keep rolling'}).click();
 await page.keyboard.down('ArrowRight');await page.waitForTimeout(300);await page.keyboard.up('ArrowRight');
 assert.equal(await page.locator('#world').count(),1);
 await assertCompactHud(320,568);
 await assertCompactHud(844,390);
 await assertCompactHud(390,640);
 assert.deepEqual(errors,[]);
 console.log('Pickle Panic mobile play, destruction, growth, pause and steering passed');
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
