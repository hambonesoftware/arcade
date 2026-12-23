import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';

const root=resolve('repo-rally');
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://local').pathname;
 const file=resolve(root,path==='/'?'index.html':path.slice(1));
 try{
  if(!file.startsWith(root+sep))throw new Error();
  const type={'.js':'text/javascript','.html':'text/html','.glb':'model/gltf-binary'}[extname(file)];
  const data=await readFile(file);
  res.writeHead(200,{'Content-Type':type||'application/octet-stream'}).end(data);
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const mobile=process.argv.includes('--webkit');
const browser=mobile?await webkit.launch():await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1200,height:720},isMobile:mobile,hasTouch:mobile});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.RALLY_URL||'http://127.0.0.1:'+server.address().port+'/');
 await page.waitForSelector('#loading',{state:'hidden',timeout:120000});
 const capture=async name=>{
  if(process.env.RALLY_CAPTURE)await page.screenshot({path:'repo-rally/screenshots/'+name+'.png'});
 };
 const sample=()=>page.evaluate(()=>{
  const s=window.__repoRally.state;
  return {distance:s.distance,speed:s.speed,mode:s.mode,crew:s.objects.filter(o=>o.type==='pursuer'&&o.role!=='parked').map(o=>o.z),camera:window.__rr.camera.position.z};
 });
 const hasAudio=await page.evaluate(()=>!!(window.AudioContext||window.webkitAudioContext));
 assert.equal(await page.locator('#sound').isVisible(),hasAudio);
 console.log('Web Audio available',hasAudio);
 if(hasAudio){
  await page.click('#sound');
  await page.waitForSelector('#sound[aria-pressed=true]');
 }
 const start=await sample();
 assert.equal(start.mode,'patrol');
 assert.equal(start.crew.length,0,'nobody is after you yet');
 await capture(mobile?'portrait':'pursuit');

 if(mobile)await page.locator('#mirror').hover();
 if(mobile)await page.mouse.down();else await page.keyboard.down('c');
 await page.waitForFunction(()=>window.__rr.camera.position.z<0);
 await capture(mobile?'portrait-rear':'look-back');
 if(mobile)await page.mouse.up();else await page.keyboard.up('c');
 await page.waitForFunction(()=>window.__rr.camera.position.z>0);
 await page.keyboard.down('ArrowLeft');
 await page.waitForFunction(()=>window.__repoRally.state.x<-.6);
 await page.keyboard.up('ArrowLeft');
 if(mobile){
  await page.setViewportSize({width:844,height:390});
  await page.waitForFunction(()=>window.__rr.camera.aspect>2);
  // Resizing clears the WebGL canvas. Wait for the first composited landscape frame.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await capture('landscape');
 }
 if(hasAudio){
  await page.click('#sound');
  await page.waitForSelector('#sound[aria-pressed=false]');
 }
 const end=await sample();
 assert.ok(end.distance>start.distance);
 // Jump farther than the full scenery ring. The road under the driver must refresh
 // immediately, including when the route wraps back to the industrial district.
 if(!mobile){
  for(const [i,zone] of ['beach','orchard','cliff','airport','plaza'].entries()){
   await page.evaluate(distance=>{
    const s=window.__repoRally.state;
    s.distance=distance;s.next=distance+100;s.objects=[];
   },(i+1)*480+15);
   await page.waitForFunction(id=>{
    const roads=window.__rr.scene.getObjectsByProperty('name','Road_'+id);
    return roads.some(m=>m.parent.position.z>=0 && m.parent.position.z<24 && m.material.roughnessMap);
   },zone,{timeout:10000});
  }
 }
 assert.deepEqual(errors,[]);
 console.log({start,end});
}finally{await browser.close();server.closeAllConnections();server.close()}
