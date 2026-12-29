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
  const type={'.js':'text/javascript','.html':'text/html','.css':'text/css','.glb':'model/gltf-binary'}[extname(file)];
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
 if(process.env.RALLY_TRACE){
  page.on('console',msg=>console.log(new Date().toISOString(),msg.text().slice(0,250)));
  page.on('pageerror',e=>console.error(e));
  await page.addInitScript(()=>{
   for(const event of ['webglcontextlost','webglcontextrestored'])
    document.addEventListener(event,()=>console.log(event),true);
   const timer=setInterval(()=>{
    console.log(document.querySelector('#loadMsg')?.textContent,!!window.__rr,window.__repoRally?.state.distance);
    if(window.__repoRally?.state.distance>0)clearInterval(timer);
   },5000);
  });
 }
 await page.goto(process.env.RALLY_URL||'http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>document.querySelector('#loading.failed') ||
  !document.querySelector('#loading')?.offsetHeight,null,{timeout:Number(process.env.RALLY_START_TIMEOUT)||120000,polling:250});
 assert.equal(await page.locator('#loading.failed').count(),0,
  [await page.locator('#loadMsg').textContent(),...errors].join('\n'));
 const capture=async name=>{
  if(process.env.RALLY_CAPTURE)await page.screenshot({path:'repo-rally/screenshots/'+name+'.png'});
 };
 const sample=()=>page.evaluate(()=>{
  const s=window.__repoRally.state;
  return {distance:s.distance,speed:s.speed,mode:s.mode,crew:s.objects.filter(o=>o.type==='pursuer'&&o.role!=='parked').map(o=>o.z),camera:window.__rr.camera.position.z};
 });
 // The menu comes first: both ways to play are one press away.
 assert.ok(await page.locator('#menu').isVisible());
 assert.equal(await page.locator('[data-start="free"]').isVisible(),true);
 if(mobile)await page.locator('[data-start="rally"]').tap();else await page.keyboard.press('Enter');
 const opening=page.locator('#arrival');
 assert.ok(await opening.isVisible());
 assert.equal(await opening.evaluate(el=>getComputedStyle(el).position),'absolute');
 assert.equal((await sample()).distance,0);
 if(process.env.RALLY_INTRO){
  for(const shot of ['bill','pocket','collector','escape']){
   await page.waitForSelector('#arrival[data-shot='+shot+']');
   assert.equal((await sample()).distance,0);
   await capture('arrival-'+shot);
  }
 }else if(mobile)await opening.locator('button').tap();
 else await page.keyboard.press('Escape');
 await opening.waitFor({state:'hidden'});
 await page.waitForFunction(()=>window.__repoRally.state.distance>0);
 const hasAudio=await page.evaluate(()=>!!(window.AudioContext||window.webkitAudioContext));
 assert.equal(await page.locator('#sound').isVisible(),hasAudio);
 console.log('Web Audio available',hasAudio);
 if(hasAudio&&await page.locator('#sound').getAttribute('aria-pressed')!=='true'){
  await page.click('#sound');
  await page.waitForSelector('#sound[aria-pressed=true]');
 }
 const start=await sample();
 assert.equal(start.mode,'patrol');
 assert.equal(start.crew.length,0,'nobody is after you yet');
 // The fox keeps its coat on while driving; the crew's only grows when one is close enough to see.
 const coats=await page.evaluate(()=>{const on=[];window.__rr.scene.traverse(o=>{if(o.name==='Coat'&&o.parent.visible)on.push(o.geometry.instanceCount);});return on;});
 assert.ok(coats.filter(n=>n>=5).length>=3,'head, tail and paws: '+coats);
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
 // Pause holds everything still, on a button or a key.
 if(mobile)await page.locator('#pauseBtn').tap();else await page.keyboard.press('p');
 await page.waitForSelector('#pause:not([hidden])');
 const held=await sample();
 await page.waitForTimeout(400);
 assert.equal((await sample()).distance,held.distance);
 if(mobile)await page.locator('#resume').tap();else await page.keyboard.press('Escape');
 await page.waitForFunction(d=>window.__repoRally.state.distance>d,held.distance);
 // The arcade adds its own link in the bottom left corner. No control may sit under it.
 assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#hud button')].filter(b=>{
  const r=b.getBoundingClientRect();
  return r.width&&r.left<90&&r.bottom>innerHeight-53;
 }).map(b=>b.id)),[]);
 const assist=page.locator('#assist');
 assert.equal(await assist.getAttribute('aria-pressed'),String(mobile));
 await assist.click();
 assert.equal(await assist.getAttribute('aria-pressed'),String(!mobile));
 await assist.click();
 const end=await sample();
 assert.ok(end.distance>start.distance);
 // A missed turn must not count as a finish. Then cross the actual side-street gate.
 const placeAt=(distance,route,x)=>page.evaluate(({distance,route,x})=>{
  Object.assign(window.__repoRally.state,{distance,route,x,u:0,vx:0,speed:25,objects:[],spawns:false,next:distance+110});
 },{distance,route,x});
 await placeAt(510,0,0);
 await page.waitForSelector('#leg[data-phase="lane"][data-side="left"]');
 assert.ok(await page.evaluate(()=>{
  const a=document.querySelector('#leg').getBoundingClientRect();
  const b=document.querySelector('#mirror').getBoundingClientRect();
  const arrows=window.__rr.scene.getObjectByName('Hideout arrows');
  return (a.left>=b.right||a.bottom<=b.top||a.right<=b.left||a.top>=b.bottom)&&arrows.visible&&arrows.geometry.drawRange.count>0;
 }));
 await page.evaluate(()=>{Object.assign(window.__repoRally.state,{mode:'pursuit',evade:0});});
 await page.waitForSelector('#leg[data-signal="blocked"]');
 assert.equal(await page.locator('#legTurn').textContent(),'Keep going');
 assert.equal(await page.evaluate(()=>window.__rr.scene.getObjectByName('Hideout arrows').visible),false);
 await page.evaluate(()=>{window.__repoRally.state.mode='patrol';});
 await placeAt(601,0,-4);
 await page.waitForSelector('#leg[data-phase="exit"]');
 assert.equal(await page.locator('#legDistance').textContent(),'NOW');
 await placeAt(664,0,0);
 await page.waitForSelector('#stop:not([hidden])');
 assert.equal(await page.locator('#stopTitle').textContent(),'Missed the exit');
 assert.ok(await page.locator('#upgrades').isHidden());
 await page.click('#depart');
 await placeAt(730,1,-24);
 await page.waitForSelector('#stop:not([hidden])');
 assert.equal(await page.locator('#stopTitle').textContent(),'Cannery Loft');
 assert.ok(await page.evaluate(()=>{
  const shop=window.__rr.scene.getObjectByName('Workshop');
  return shop.visible&&['Entry shutter','Exit shutter'].every(name=>shop.getObjectByName(name).scale.y===1);
 }));
 // Inside, the baked showroom stands in for the drive-through bay, and nothing outside is drawn.
 await page.waitForFunction(()=>window.__rr.scene.getObjectByName('Showroom plaza')?.visible);
 assert.equal(await page.locator('#upgrades button').count(),4);
 assert.equal(await page.locator('#upgrades .signature b').textContent(),'Dockside ram bar');
 assert.ok(await page.locator('#fit').isHidden());
 // Trying a part on shows it on the car without spending the upgrade.
 await page.locator('[data-part="exhaust"]').click();
 await page.waitForFunction(()=>window.__repoRally.state.rally.fitTime===1&&window.__rr.scene.getObjectByName('Upgrades'));
 assert.deepEqual(await page.evaluate(()=>window.__repoRally.state.parts),{});
 await page.locator('[data-part="engine"]').click();
 assert.equal(await page.locator('#fit').textContent(),'Fit cold-air box');
 assert.match(await page.locator('#comparison').innerText(),/0–100 km/);
 await page.click('[title="Lagoon blue"]');
 assert.equal(await page.evaluate(()=>localStorage.getItem('repo-rally-paint')),'Lagoon blue');
 await page.click('#channel');
 await page.click('[title="Honey gold"]');
 assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('repo-rally-paint'),localStorage.getItem('repo-rally-stripes')]),['Lagoon blue','Honey gold']);
 await page.click('#compare');
 assert.ok(await page.locator('#fit').isDisabled());
 assert.deepEqual(await page.evaluate(()=>window.__repoRally.state.parts),{});
 await page.click('#compare');
 assert.ok(await page.locator('#fit').isEnabled());
 await page.click('#detail');
 await page.waitForFunction(()=>window.__rr.camera.fov<30);
 await page.click('#detail');
 await page.waitForFunction(()=>window.__rr.camera.fov>40);
 // Panel, buttons and cards all fit on the screen.
 assert.ok(await page.evaluate(()=>{const r=document.querySelector('#workshop').getBoundingClientRect(),w=document.querySelector('#workshop');return r.top>=0&&r.bottom<=innerHeight&&w.scrollHeight<=w.clientHeight+1;}));
 // The simulation is paused, but the camera should still lift for the engine.
 await page.waitForFunction(()=>window.__rr.camera.position.y>1.65);
 if(mobile)await page.locator('#fit').tap();
 else await page.locator('#fit').press('Enter');
 assert.equal(await page.evaluate(()=>window.__repoRally.mode),'stop');
 assert.ok(await page.locator('#fit').isHidden());
 assert.equal(await page.locator('#upgrades button:enabled').count(),0);
 await capture(mobile?'stop-landscape':'stop-desktop');
 await page.click('#depart');
 await page.waitForFunction(()=>window.__repoRally.state.distance>732);
 assert.ok(await page.evaluate(()=>window.__rr.scene.getObjectByName('Exit shutter').scale.y<.01));
 assert.equal(await page.evaluate(()=>window.__repoRally.state.parts.engine),1);
 assert.match(await page.locator('#legName').textContent(),/Tidepool Pier/);
 assert.equal(await page.locator('#leg').getAttribute('data-side'),'right');
 for(const name of ['Far Chase','Hood','Close Chase']){
  if(mobile)await page.locator('#view').tap();
  else await page.keyboard.press('v');
  await page.waitForFunction(name=>{
   const z=window.__rr.camera.position.z;
   return localStorage.getItem('repo-rally-view')===name&&
    (name==='Hood'?z<0:name==='Far Chase'?z>5.6:z>0&&z<5.6);
  },name);
  assert.equal(await page.locator('#view span').textContent(),name);
 }
 // Jump farther than the full scenery ring. The road under the driver must refresh
 // immediately, including when the route wraps back to the industrial district.
 if(!mobile){
  await page.evaluate(()=>{window.__repoRally.state.rally=null;});
  await placeAt(717,1,-24);
  await page.waitForFunction(()=>window.__repoRally.state.distance>=732);
  assert.ok(await page.evaluate(()=>{
   const shop=window.__rr.scene.getObjectByName('Workshop');
   return shop.visible&&['Entry shutter','Exit shutter'].every(name=>shop.getObjectByName(name).scale.y<.01);
  }));
  for(const [i,zone] of ['beach','orchard','cliff','airport','plaza'].entries()){
   await page.evaluate(distance=>{
    const s=window.__repoRally.state;
    s.distance=distance;s.next=distance+100;s.objects=[];
   },(i+1)*2688+15);
   await page.waitForFunction(id=>{
    const roads=window.__rr.scene.getObjectsByProperty('name','Road_'+id);
    return roads.some(m=>m.parent.position.z>=0 && m.parent.position.z<24 && m.material.roughnessMap);
   },zone,{timeout:10000});
  }
 }
 // Paying it off shows the results, and Play again starts a new run.
 await page.evaluate(()=>{const s=window.__repoRally.state;s.objects=[];s.spawns=false;s.mode='cooldown';s.debt=5;s.bounty=50;s.hidden=true;s.cordon={from:s.distance,at:s.distance+300,left:9};});
 await page.waitForSelector('#results:not([hidden])');
 assert.match(await page.locator('#resultRows').innerText(),/Your time\s+\d+:\d\d\.\d/);
 await page.waitForTimeout(500);
 if(mobile)await page.locator('#again').tap();else await page.click('#again');
 await page.waitForFunction(()=>window.__repoRally.mode==='play'&&window.__repoRally.state.debt>14000&&window.__repoRally.state.distance<200);
 if(process.env.RALLY_RESTORE){
  await page.evaluate(async()=>{
   const canvas=document.querySelector('#world');
   const ext=window.__rr.renderer.getContext().getExtension('WEBGL_lose_context');
   if(!ext)throw new Error('WEBGL_lose_context unavailable');
   const s=window.__repoRally.state;
   const lost=new Promise(resolve=>canvas.addEventListener('webglcontextlost',resolve,{once:true}));
   const restored=new Promise(resolve=>canvas.addEventListener('webglcontextrestored',resolve,{once:true}));
   ext.loseContext();
   await lost;
   const distance=s.distance;
   await new Promise(resolve=>setTimeout(resolve,300));
   if(s.distance!==distance)throw new Error('Simulation moved during graphics loss');
   ext.restoreContext();
   await restored;
   if(s!==window.__repoRally.state)throw new Error('Run reset');
  });
  const before=await sample();
  await page.waitForFunction(d=>window.__repoRally.state.distance>d,before.distance);
  assert.equal(await page.locator('#loading').isVisible(),false);
 }
 assert.deepEqual(errors,[]);
 console.log({start,end});
}finally{await browser.close();server.closeAllConnections();server.close()}
