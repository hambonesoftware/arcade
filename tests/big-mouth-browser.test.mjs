// Plays Big Mouth in Chromium with a scripted voice in place of a microphone.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,extname,join} from 'node:path';
import {chromium} from 'playwright';

const root=existsSync('_site/games/big-mouth')?resolve('_site/games/big-mouth'):resolve('big-mouth'),shots=process.env.SHOTS,rate=48000,dir=await mkdtemp(join(tmpdir(),'big-mouth-'));
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const server=createServer(async(q,s)=>{try{const p=new URL(q.url,'http://x').pathname,f=resolve(root,'.'+(p==='/'?'/index.html':p));if(!f.startsWith(root+'/'))throw 0;const d=await readFile(f);s.writeHead(200,{'content-type':mime[extname(f)]||'application/octet-stream'});s.end(d);}catch{s.writeHead(404);s.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
// script: [seconds, loudness 0-1, Hz, strength of each harmonic]
const plain=[.5,.35,.15],ort=[.22,.62,.3,.12,.05],eee=[.5,.06,.03,.02,.02,.03,.08,.16,.3,.24,.14];
async function wav(name,script){
  const total=Math.round(script.reduce((n,[s])=>n+s,0)*rate),data=Buffer.alloc(44+total*2);data.write('RIFF',0);data.writeUInt32LE(36+total*2,4);data.write('WAVEfmt ',8);data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);data.writeUInt32LE(rate,24);data.writeUInt32LE(rate*2,28);data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(total*2,40);
  let at=0;for(const [s,gain,hz,sound=plain] of script)for(let i=0;i<Math.round(s*rate);i++,at++){const t=at/rate*hz*2*Math.PI,v=gain*sound.reduce((n,a,k)=>n+a*Math.sin((k+1)*t),0)+(Math.random()-.5)*.002;data.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v))*32767),44+at*2);}
  const path=join(dir,name+'.wav');await writeFile(path,data);return path;
}
async function open(voice,{deny=false,wide=false}={}){
  const args=['--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required'];if(!deny)args.push('--use-fake-ui-for-media-stream');if(voice)args.push('--use-file-for-fake-audio-capture='+voice);if(process.env.FACE)args.push('--use-file-for-fake-video-capture='+process.env.FACE);
  const browser=await chromium.launch({headless:true,args}),page=await browser.newPage({viewport:wide?{width:1280,height:800}:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
  return {browser,page,errors,shot:n=>shots?page.screenshot({path:join(shots,n+'.png')}):null,score:async()=>Number(await page.locator('#score').textContent())};
}
const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
const setup=[[2.6,0,200],[.6,.08,200]];
async function sealRun(){
  const {browser,page,errors,shot,score}=await open(await wav('seal',[...setup,[.8,0,200],...Array(40).fill([[.45,.6,240,ort],[.5,0,240],[.45,.6,240,ort],[.5,0,240],[.45,.6,240,ort],[1.8,0,240]]).flat()]));
  try{
    assert.ok(await fits(page));await page.waitForTimeout(300);await shot('menu');
    // Start at the third level, where this uneven beat always ends the game before long.
    await page.evaluate(()=>localStorage.setItem('bigmouth-level',2));
    await page.locator('[data-game=seal]').click();await page.locator('#tune-title',{hasText:'Bark “ort!”'}).waitFor({timeout:12000});await shot('tune');
    await page.locator('#hud').waitFor({timeout:15000});await page.waitForFunction(()=>Number(document.querySelector('#score').textContent)>=10,null,{timeout:20000});await shot('seal');for(let i=2;i<6;i++){await page.waitForTimeout(1300);await shot('seal'+i);}
    assert.ok(await page.evaluate(()=>document.querySelector('#face').videoWidth>0),'the face must be on screen');
    await page.locator('#pause').click();const held=await score();await page.waitForTimeout(400);assert.equal(await score(),held);await page.locator('#resume').click();
    await page.locator('#ending').waitFor({timeout:110000});await page.waitForTimeout(250);await shot('ending');assert.ok(await page.locator('#photo').isVisible(),'a photo of the loudest moment');
    await page.locator('#home').click();assert.match(await page.locator('[data-best=seal]').textContent(),/Best \d+/);
    assert.equal(await page.evaluate(()=>document.querySelector('#face').srcObject),null,'camera and microphone are released');assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
async function wrongSound(){
  const {browser,page,errors}=await open(await wav('eee',[...setup,[.8,0,200],...Array(30).fill([[.45,.6,240,eee],[.3,0,240]]).flat()]));
  try{await page.locator('[data-game=seal]').click();await page.getByText('More like “ort!”').waitFor({timeout:20000});assert.ok(await page.locator('#hud').isHidden());assert.deepEqual(errors,[]);}finally{await browser.close();}
}
async function holes(){
  const {browser,page,errors,shot}=await open(await wav('holes',[...setup,[.9,0,200],[60,.12,196]]),{wide:true});
  try{
    await page.locator('[data-game=holes]').click();await page.getByText('Sing a low “dooo”').waitFor({timeout:12000});
    await page.locator('#hud').waitFor({timeout:15000});await page.waitForTimeout(3200);await shot('holes');await page.setViewportSize({width:390,height:844});await page.waitForTimeout(900);await shot('holes-phone');
    // Holding Do forever: right for every Do, wrong for the rest, so the game ends.
    await page.locator('#ending').waitFor({timeout:45000});assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
const uh=[.25,.45,1,.35,.3,.1],oo=[1,.25,.05,.06,.06,.03];
async function pingPong(){
  const three=(hz,sound)=>Array(3).fill([[.35,.3,hz,sound],[.35,0,hz]]).flat();
  const {browser,page,errors,shot}=await open(await wav('pong',[...setup,[1.3,0,200],...three(220,uh),[1.4,0,200],...three(200,oo),[2.5,0,200],...Array(60).fill([[.35,.4,220,uh],[.6,0,200],[.35,.4,200,oo],[.6,0,200]]).flat()]));
  try{
    await page.locator('[data-game=pong]').click();await page.locator('#tune-title',{hasText:'Player One'}).waitFor({timeout:15000});await shot('pong-one');
    await page.locator('#tune-title',{hasText:'Player Two'}).waitFor({timeout:12000});await page.locator('#hud').waitFor({timeout:20000});assert.ok(await fits(page));
    await page.waitForFunction(()=>Number(document.querySelector('#score').textContent)+Number(document.querySelector('#lives strong').textContent)>=2,null,{timeout:30000});await shot('pong');assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
async function pingPongByHand(){
  const {browser,page,errors,shot}=await open(null,{deny:true,wide:true});
  try{
    await page.locator('[data-game=pong]').click();await page.locator('#tune-quiet').click({timeout:10000});await page.locator('#hud').waitFor({timeout:10000});await page.waitForTimeout(300);
    await page.keyboard.press('2');await page.waitForTimeout(150);await page.keyboard.press('1');await page.waitForTimeout(1750);await shot('pong-hand');await page.keyboard.press('2');
    // One lets the return go by, so Two scores, and the rally was two hits long.
    await page.waitForFunction(()=>document.querySelector('#lives strong').textContent==='1',null,{timeout:6000});assert.equal(await page.locator('#score').textContent(),'0');assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
async function sprint(){
  const three=(hz,sound)=>[.12,.2,.45].flatMap(v=>[[.35,v,hz,sound],[.35,0,hz]]);
  const {browser,page,errors,shot}=await open(await wav('sprint',[...setup,[1.3,0,200],...three(220,uh),[1.4,0,200],...three(200,oo),[2.5,0,200],...Array(60).fill([[.35,.4,220,uh],[.6,0,200],[.35,.4,200,oo],[.6,0,200]]).flat()]));
  try{
    await page.locator('[data-game=sprint]').click();await page.locator('#tune-title',{hasText:'Player One'}).waitFor({timeout:15000});await page.locator('#hud').waitFor({timeout:30000});assert.ok(await fits(page));
    await page.evaluate(()=>{window.said=[];const el=document.querySelector('#shout');new MutationObserver(()=>said.push(el.textContent)).observe(el,{childList:true});});
    // Both players run at once, by thumb, and shout when the dash is ready.
    const run=page.evaluate(async()=>{const c=document.querySelector('#stage'),w=innerWidth,y=innerHeight*.9;for(let i=0;i<900&&document.querySelector('#ending').hidden;i++){for(const x of [w*(i%2?.36:.12),w*(i%2?.88:.62)])c.dispatchEvent(new PointerEvent('pointerdown',{clientX:x,clientY:y,pointerId:9,bubbles:true}));await new Promise(r=>setTimeout(r,125));}}).catch(()=>{});
    for(let i=0;i<8;i++){await page.waitForTimeout(1700);await shot('sprint'+i);}
    await page.locator('#ending').waitFor({timeout:80000});await page.waitForTimeout(250);await shot('sprint-ending');assert.match(await page.locator('#ending-title').textContent(),/Player (One|Two) wins/);
    assert.ok(await page.evaluate(()=>said.some(t=>/^(Dash|Zoom)!$/.test(t))),'a shout sets off a dash');
    await page.locator('#home').click();await run;assert.match(await page.locator('[data-best=sprint]').textContent(),/Fastest \d+\.\d\d s/);assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
async function sprintByHand(){
  const {browser,page,errors,shot}=await open(null,{deny:true,wide:true});
  try{
    await page.locator('[data-game=sprint]').click();await page.locator('#tune-quiet').click({timeout:10000});await page.locator('#hud').waitFor({timeout:10000});
    // Two runs on the arrow keys while One stands still, so Two must win.
    for(let i=0;i<330&&await page.locator('#ending').isHidden();i++){await page.keyboard.press(i%2?'ArrowLeft':'ArrowRight');if(i%12===0)await page.keyboard.press('ArrowUp');if(i===60)await shot('sprint-hand');await page.waitForTimeout(95);}
    await page.locator('#ending').waitFor({timeout:15000});assert.match(await page.locator('#ending-title').textContent(),/Player Two wins/);assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
async function byHand(){
  const {browser,page,errors,shot}=await open(null,{deny:true});
  try{
    await page.locator('[data-game=copycat]').click();await page.locator('#tune-quiet').click({timeout:10000});await page.locator('#hud').waitFor({timeout:10000});
    await page.waitForTimeout(900);await shot('copycat');
    const box=await page.locator('#stage').boundingBox(),y=semi=>box.height*.86-(semi+1)/14*box.height*.62;await page.mouse.move(200,y(0));await page.mouse.down();
    for(let i=0;i<60&&!Number(await page.locator('#score').textContent());i++){await page.mouse.move(200+i%2,y([0,4,7][Math.floor(i/5)%3]));await page.waitForTimeout(100);}
    assert.ok(Number(await page.locator('#score').textContent())>=10,'playable without a microphone');assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
try{await Promise.all([sealRun(),wrongSound(),holes(),byHand(),pingPong(),pingPongByHand()]);await Promise.all([sprint(),sprintByHand()]);console.log('PASS: voice set-up, barking, ping pong, sprint, wrong sounds, singing, pause, photo, released camera, and play without a microphone');}
finally{server.close();await rm(dir,{recursive:true,force:true});}
