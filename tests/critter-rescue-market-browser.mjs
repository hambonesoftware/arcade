import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {request} from 'node:http';
const port=8767,server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{stdio:'ignore'}),base='http://127.0.0.1:'+port+'/critter-rescue/market/';
let browser;
try {
 await mkdir('test-results/market',{recursive:true});
 const reachable=()=>new Promise(resolve=>{const req=request(base,{method:'HEAD'},res=>{res.resume();resolve(res.statusCode===200);});req.on('error',()=>resolve(false));req.setTimeout(1000,()=>{req.destroy();resolve(false);});req.end();});
 let ready=false;for(let i=0;i<50;i++){if(await reachable()){ready=true;break;}await new Promise(r=>setTimeout(r,100));}assert.ok(ready,'local test server ready');
 browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const [name,width,height,touch] of [['desktop',1440,900,false],['iphone',390,844,true],['ipad',820,1180,true],['iphone-landscape',844,390,true]].filter(v=>!process.env.MARKET_VIEWPORT||v[0]===process.env.MARKET_VIEWPORT)){
  const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(name+' browser exception: '+e.stack);});
  await page.goto(base);await page.locator('#begin').click({timeout:30000});
  await page.waitForFunction(()=>window.marketState()?.started);
  await page.locator('#zoomIn').click();assert.ok(await page.evaluate(()=>marketState().camera.zoom>1));
  await page.locator('#orbitRight').click();assert.ok(await page.evaluate(()=>marketState().camera.yaw>0));
  await page.locator('#camera').click();await page.locator('#camera').click();
  await page.waitForTimeout(600);
  const box=await page.locator('#world').boundingBox(),x=box.x+box.width*.48,y=box.y+box.height*.5;
  if(touch){const c=await page.context().newCDPSession(page);await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-20,y,id:1},{x:x+20,y,id:2}]});await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-50,y:y+12,id:1},{x:x+50,y:y+12,id:2}]});await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await c.detach();assert.ok(await page.evaluate(()=>marketState().camera.zoom>1));}else{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+70,y+25,{steps:5});await page.mouse.up();assert.ok(await page.evaluate(()=>marketState().camera.pan.some(v=>Math.abs(v)>.1)));}
  await page.locator('#camera').click();await page.locator('#camera').click();await page.waitForTimeout(700);
  const machine=page.locator('[data-machine="water"]');await machine.click({timeout:15000});
  await page.waitForFunction(()=>marketState().study?.step==='observe'&&marketState().job?.phase==='study',{},{timeout:30000});
  await page.screenshot({path:'test-results/market/'+name+'-observe.png'});
  assert.equal(await page.locator('#studyPanel [data-crew]').count(),0);
  assert.equal(await page.locator('#studyPanel .team-status span').count(),4);
  const part=n=>page.locator('#studyPanel [data-part="'+n+'"]');
  const act=()=>page.locator('#coachAction');
  const idle=async()=>{try{await page.waitForFunction(()=>!marketState().study?.busy,{},{timeout:90000});}catch(e){console.error(name+' stalled state',await page.evaluate(()=>marketState()),errors);throw e;}assert.deepEqual(errors,[]);};
  const help=async(capture=false)=>{
   await page.waitForFunction(()=>marketState().team.waiting,{},{timeout:90000});
   assert.equal(await page.evaluate(()=>marketState().team.progress),0);
   await page.waitForTimeout(250);assert.equal(await page.evaluate(()=>marketState().team.waiting),true);
   const b=await page.locator('#assistHold').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
   if(capture)await page.screenshot({path:'test-results/market/'+name+'-assist-request.png'});
   let c=null;if(touch){c=await page.context().newCDPSession(page);await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});}else{await page.mouse.move(x,y);await page.mouse.down();}
   try{await page.waitForFunction(()=>marketState().team.progress>.25||!marketState().team.waiting,{},{timeout:30000});if(capture&&await page.evaluate(()=>marketState().team.waiting))await page.screenshot({path:'test-results/market/'+name+'-helping-hand.png'});await page.waitForFunction(()=>!marketState().team.waiting,{},{timeout:30000});}finally{if(c){await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await c.detach();}else await page.mouse.up();}
  };
  assert.equal(await page.evaluate(()=>marketState().edition),'better-together-v1');
  await page.waitForTimeout(1000);
  const handle=page.locator('#directHandle');await handle.waitFor({state:'visible'});const hr=await handle.boundingBox(),hx=hr.x+hr.width/2,hy=hr.y+hr.height/2;
  if(touch){const c=await page.context().newCDPSession(page);await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:hx,y:hy,id:1}]});await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:hx+(hx>width/2?-85:85),y:hy,id:1}]});await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await c.detach();}else{await page.mouse.move(hx,hy);await page.mouse.down();await page.mouse.move(hx+(hx>width/2?-85:85),hy,{steps:6});await page.mouse.up();}
  await idle();assert.equal(await page.evaluate(()=>marketState().study.turns),1,'gesture turned machine');
  await page.locator('#operate').click();await idle();
  assert.equal(await page.evaluate(()=>marketState().study.step),'remove');
  await part('Axle').click();assert.ok(await act().isDisabled());
  assert.equal(await page.evaluate(()=>marketState().study.removed.length),0);
  for(const n of ['Gear','Paddle wheel','Axle','Support frame']){
   await part(n).click();assert.equal(await page.evaluate(()=>marketState().study.busy),false);
   await act().click();assert.equal(await page.evaluate(()=>marketState().study.motion),'inspect');await idle();
   assert.ok(await page.evaluate(n=>marketState().study.inspected.includes(n),n));
   assert.equal(await page.evaluate(()=>marketState().study.participants.length),4);assert.ok(await act().isEnabled());assert.equal(await page.locator('#chooseHelper').count(),0);
   if(n==='Paddle wheel')await page.evaluate(()=>{window.carryCapture=null;const observe=()=>{const s=marketState();if(s.study?.motion==='remove'&&s.camera.shot==='FOLLOWING THE LOAD'&&s.crew[s.study.worker].clip==='Carry'&&s.crew[s.study.helper]?.clip==='Carry'&&s.crew[s.study.worker].contact&&s.crew[s.study.helper].contact){window.carryCapture=s;return;}requestAnimationFrame(observe);};requestAnimationFrame(observe);});
   await act().click();
   if(['Paddle wheel','Support frame'].includes(n))await help(n==='Paddle wheel');
   if(n==='Paddle wheel'){await page.waitForFunction(()=>window.carryCapture!==null,{},{timeout:90000});const state=await page.evaluate(()=>window.carryCapture);assert.notEqual(state.study.worker,state.study.helper);assert.equal(state.crew[state.study.worker].clip,'Carry');assert.equal(state.crew[state.study.helper].clip,'Carry');assert.ok(state.crew[state.study.worker].contact?.hands.length===2);assert.ok(state.crew[state.study.helper].contact?.hands.length===2);if(!state.compatibility){assert.ok(state.crew[state.study.worker].gripErrors.every(Number.isFinite));assert.ok(state.crew[state.study.helper].gripErrors.every(Number.isFinite));}if(await page.evaluate(()=>marketState().camera.shot==='FOLLOWING THE LOAD'))await page.screenshot({path:'test-results/market/'+name+'-team-carry.png'});}
   await idle();
  }
  assert.equal(await page.evaluate(()=>marketState().study.step),'test');
  await page.screenshot({path:'test-results/market/'+name+'-disassembled.png'});
  for(const n of ['Gear','Paddle wheel','Axle','Support frame']){await part(n).click();await act().click();await idle();}
  for(const n of ['Support frame','Axle','Paddle wheel','Gear']){await part(n).click();await act().click();if(['Paddle wheel','Support frame'].includes(n))await help();await idle();}
  assert.equal(await page.evaluate(()=>marketState().study.step),'verify');assert.equal(await page.evaluate(()=>marketState().known.length),0);
  for(let i=0;i<2;i++){await page.locator('#operate').click();await idle();}
  assert.equal(await page.evaluate(()=>marketState().known.length),4);
  assert.ok(await page.evaluate(()=>marketState().studied.includes('water')));
  await page.waitForTimeout(1600);assert.equal(await page.evaluate(()=>marketState().team.assists),4);await page.locator('#homeBtn').click();await page.waitForFunction(()=>marketState().team.home&&marketState().crew.every(c=>c.clip!=='Walk'),{},{timeout:30000});await page.waitForTimeout(600);await page.screenshot({path:'test-results/market/'+name+'-our-home.png'});await page.locator('#journalBtn').click();assert.match(await page.locator('#modalBody').textContent(),/A helping hand/);await page.locator('#close').click();await page.locator('#homeLeave').click();await page.locator('#library').click();assert.match(await page.locator('#modalBody').textContent(),/4 \/ 16/);await page.locator('#close').click();
  await page.locator('#restart').click();assert.equal(await page.evaluate(()=>marketState().studied.length),0);assert.equal(await page.evaluate(()=>marketState().known.length),4);
  assert.deepEqual(errors,[],name+' browser exceptions');console.log('PASS '+name);await page.close();
 }
}finally{await browser?.close();server.kill();}
