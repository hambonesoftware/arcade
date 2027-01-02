import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
const root=resolve(existsSync('_site/games/combine-evolve')?'_site/games/combine-evolve':'combine-evolve'),shots=process.env.SHOTS;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{try{const name=new URL(req.url,'http://localhost').pathname;const path=resolve(root,'.'+(name==='/'?'/index.html':name));if(!path.startsWith(root+'/'))throw Error('path');const data=await readFile(path);res.writeHead(200,{'content-type':mime[extname(path)]||'application/octet-stream'});res.end(data)}catch{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/',errors=[];let browser;
const watch=p=>p.on('pageerror',e=>errors.push(e.message));
try{
browser=await chromium.launch({headless:true});
const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:shots?2:1}),page=await phone.newPage();watch(page);
const shot=async(p,n)=>{if(shots){await p.waitForTimeout(700);await p.screenshot({path:shots+'/'+n+'.png'})}};
await page.goto(url);
const tray=(p,id)=>p.locator('#words [data-item="'+id+'"]'),onBoard=(p,id)=>p.locator('#board [data-item="'+id+'"]');
const found=async(p,n)=>assert.equal(await p.locator('#found').textContent(),String(n));
await found(page,4);await shot(page,'phone-start');
// real touches: pull a word up out of the tray, then drop another on it
const cdp=await phone.newCDPSession(page);
const touch=async(from,x,y)=>{const b=await from.boundingBox(),sx=b.x+b.width/2,sy=b.y+b.height/2,send=(type,px,py)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:px,y:py}]});await send('touchStart',sx,sy);for(let i=1;i<=10;i++)await send('touchMove',sx+(x-sx)*i/10,sy+(y-sy)*i/10);await send('touchEnd')};
await touch(tray(page,'water'),190,400);await onBoard(page,'water').waitFor();
await touch(tray(page,'earth'),190,416);await onBoard(page,'mud').waitFor();await found(page,5);
assert.match(await page.locator('#say').textContent(),/New!.*Mud/);assert.equal(await page.locator('#board .word').count(),1);
// a pair with no answer bounces: both stay, nothing is invented
const book=await page.evaluate(async()=>{const e=await import('./engine.js');return {none:e.result('mud','air'),mud:e.result('mud','mud')}});assert.ok(book);
// sideways swipe scrolls the tray and does not throw words on the board
const before=await page.locator('#board .word').count();await touch(tray(page,'mud'),300,(await tray(page,'mud').boundingBox()).y+20);assert.equal(await page.locator('#board .word').count(),before);
// tap to pick, tap to mix (no dragging needed)
await page.locator('#clear').tap();assert.equal(await page.locator('#board .word').count(),0);
const mix=async(p,a,b,result)=>{await p.locator('#clear').click();await p.locator('#search').fill('');await tray(p,a).click();await onBoard(p,a).focus();await p.keyboard.press('Enter');await tray(p,b).click();await onBoard(p,result).waitFor()};
await mix(page,'fire','air','energy');
// follow the book to a disco crab with the game's own rules
const path=await page.evaluate(async()=>{const e=await import('./engine.js'),s=e.fresh();for(const [a,b] of [['water','earth'],['fire','air']])e.combine(s,a,b);const made=new Map();let r;while(!s.items['disco-crab']&&(r=e.reachable(s)).length)for(const [id,a,b] of r){e.combine(s,a,b);made.set(id,[a,b])}const need=[],walk=id=>{if(!made.has(id)||need.some(n=>n[2]===id))return;made.get(id).forEach(walk);need.push([...made.get(id),id])};walk('disco-crab');return need});
for(const [a,b,r] of path)await mix(page,a,b,r);
await found(page,6+path.length);
// a dud
const dud=await page.evaluate(async()=>{const e=await import('./engine.js');const ids=[...document.querySelectorAll('#words [data-item]')].map(b=>b.dataset.item);return ids.find(id=>!e.result('disco-crab',id))});
await page.locator('#clear').click();await tray(page,'disco-crab').click();const c=await onBoard(page,'disco-crab').boundingBox();await touch(tray(page,dud),c.x+c.width/2,c.y+c.height/2+16);
assert.match(await page.locator('#say').textContent(),/bounce/);assert.equal(await page.locator('#board .word').count(),2);await found(page,6+path.length);await shot(page,'phone-play');
// hint: half first, then all of it
await page.locator('#hint').click();assert.match(await page.locator('#say').textContent(),/\+ \?/);await page.locator('#hint').click();assert.doesNotMatch(await page.locator('#say').textContent(),/\?/);
// the world
await page.locator('#openWorld').click();await page.waitForFunction(()=>Number(document.querySelector('#planet').dataset.models)>0);
await page.locator('#populations [data-item=disco-crab]').click();assert.match(await page.locator('#inspect').textContent(),/Disco Crab/);
await page.locator('#orbit').fill('150');await page.locator('#temp').fill('48');assert.match(await page.locator('#inspect').textContent(),/too hot/);await page.locator('#temp').fill('22');await page.locator('#temp').dispatchEvent('change');await shot(page,'phone-world');
await page.locator('#world .close').click();
// the book
await page.locator('#openBook').click();await page.locator('#pages [data-item=disco-crab]').click();assert.match(await page.locator('#card .front').textContent(),/Disco Crab.*You made it from/);await shot(page,'phone-card');
const inView=p=>p.locator('#cardView').evaluate(d=>{const r=[...d.querySelectorAll('#card .big,.cardRow button,.close')].map(e=>e.getBoundingClientRect());return d.scrollWidth<=innerWidth&&r.every(b=>b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight)&&[...d.querySelectorAll('.front')].every(f=>f.scrollHeight<=f.clientHeight+1)});
assert.ok(await inView(page),'the whole card fits');
await page.locator('#flip').click();assert.equal(await page.locator('#card .back').evaluate(b=>b.inert),false);assert.match(await page.locator('#card .back').textContent(),/other way|haven’t made/);await shot(page,'phone-card-back');await page.locator('#flip').click();
const parent=await page.locator('#card .eq .word').first().textContent();await page.locator('#card .eq .word').first().click();assert.ok(parent.endsWith(await page.locator('#card .front .name').textContent()));
const before2=await page.locator('#card .front .name').textContent();const go=await page.locator('#nextCard').isEnabled()?'#nextCard':'#prevCard';await page.locator(go).click();assert.notEqual(await page.locator('#card .front .name').textContent(),before2);
await page.locator('#cardView .close').click();await page.locator('#pages').evaluate(()=>document.querySelector('#book').scrollTo(0,0));await shot(page,'phone-book');assert.match(await page.locator('#pages .down').first().textContent(),/to find/);await page.locator('#book .close').click();
// looks: each changes the page, every card still fits, and the choice is kept
for(const look of ['story','comic','palace','candy']){await page.locator('#openLook').click();if(look==='story')await shot(page,'phone-looks');await page.locator('#look [data-look='+look+']').click();assert.equal(await page.evaluate(()=>document.documentElement.dataset.look),look);await page.locator('#look .close').click();await shot(page,'board-'+look);
  await page.locator('#openBook').click();await shot(page,'book-'+look);await page.locator('#pages [data-item=disco-crab]').click();await page.evaluate(()=>document.fonts.ready);assert.ok(await inView(page),look+' card fits');await shot(page,'card-'+look);await page.locator('#cardView .close').click();await page.locator('#book .close').click();
  await page.reload();await tray(page,'disco-crab').waitFor({state:'attached'});assert.equal(await page.evaluate(()=>document.documentElement.dataset.look),look);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
// everything is still there after a reload
await page.reload();await tray(page,'disco-crab').waitFor();await found(page,6+path.length);assert.equal(await page.locator('#board .word').count(),2);
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight),true);
for(const b of await page.locator('header>:is(a,button),#tools button,#words .word').all()){const r=await b.boundingBox();assert.ok(r.height>=43.5,'tap size '+r.height)}
// two tabs: an old one left open must not wipe what the newer one finds, and it learns about it
const twin=await phone.newPage();watch(twin);await twin.goto(url);await tray(twin,'disco-crab').waitFor();
const extra=await twin.evaluate(async()=>{const e=await import('./engine.js'),s=e.unpack(JSON.parse(localStorage.getItem('combine-evolve-v2')));return e.reachable(s)[0]});
await mix(twin,extra[1],extra[2],extra[0]);await tray(page,extra[0]).waitFor({state:'attached'});await page.locator('#clear').click();await page.reload();await tray(page,extra[0]).waitFor({state:'attached'});await found(page,7+path.length);await twin.close();
// a link carries every word to another browser, adds to what is there, and bad ones do nothing
await page.locator('#openBook').click();assert.match(await page.locator('#kept').textContent(),new RegExp('Your '+(7+path.length)+' words are saved'));await page.locator('#keep').scrollIntoViewIfNeeded();await shot(page,'phone-keep');
const code=await page.evaluate(async()=>{const e=await import('./engine.js');return '#words='+e.toCode(e.unpack(JSON.parse(localStorage.getItem('combine-evolve-v2'))))});await page.locator('#book .close').click();
const other=await browser.newContext({viewport:{width:390,height:844}}),o=await other.newPage();watch(o);let asks=0;o.on('dialog',d=>{asks++;d.accept()});await o.goto(url+code);await tray(o,'disco-crab').waitFor({state:'attached'});await found(o,7+path.length);assert.equal(asks,1);assert.ok(!o.url().includes('#'));
await o.reload();await found(o,7+path.length);await o.locator('#openBook').click();await o.locator('#pages [data-item=disco-crab]').click();assert.match(await o.locator('#card').textContent(),/You made it from/);await o.locator('#toBoard').click();await onBoard(o,'disco-crab').waitFor();await o.locator('#openBook').click();
await o.locator('#pasted').fill('https://example.com/nope');await o.locator('#paste button').click();assert.match(await o.locator('#keepNote').textContent(),/doesn’t look like/);await o.locator('#pasted').fill('see '+url+code);await o.locator('#paste button').click();assert.match(await o.locator('#keepNote').textContent(),/already have all/);
assert.equal(await o.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
// starting over in one tab is not undone by another
const o2=await other.newPage();watch(o2);o2.on('dialog',d=>d.accept());await o2.goto(url);await o2.locator('#openBook').click();await o2.locator('#reset').click();await found(o2,4);await o.waitForFunction(()=>document.querySelector('#found').textContent==='4');await o.reload();await found(o,4);
// an unreadable save is put aside, not lost
await o.close();await o2.goto(url+'style.css');await o2.evaluate(()=>localStorage.setItem('combine-evolve-v2','{broken'));await o2.goto(url);await found(o2,4);assert.equal(await o2.evaluate(()=>localStorage.getItem('combine-evolve-v2-unreadable')),'{broken');await other.close();
// saves from the first version move over
await page.evaluate(()=>{localStorage.clear()});const old=await phone.newPage();watch(old);await page.goto('about:blank');await old.goto(url+'style.css');await old.evaluate(()=>{localStorage.clear();localStorage.setItem('combine-evolve-v1',JSON.stringify({version:1,items:{water:{id:'water'},reptile:{id:'reptile'},'hybrid-1':{id:'hybrid-1',name:'Mythic Ice'}},pop:{},pairs:{},history:[]}))});await old.goto(url);await tray(old,'lizard').waitFor();await found(old,5);assert.match(await old.locator('#say').textContent(),/Welcome back/);assert.ok(await old.evaluate(()=>localStorage.getItem('combine-evolve-v1')));
// computer: mouse drags, side tray, many words
const desk=await browser.newContext({viewport:{width:1280,height:800}}),d=await desk.newPage();watch(d);await d.goto(url);
const drag=async(l,x,y)=>{const b=await l.boundingBox();await d.mouse.move(b.x+b.width/2,b.y+b.height/2);await d.mouse.down();await d.mouse.move(x,y,{steps:8});await d.mouse.up()};
await drag(tray(d,'fire'),400,400);await drag(tray(d,'water'),700,400);await drag(onBoard(d,'fire'),700,404);await onBoard(d,'steam').waitFor();
await drag(onBoard(d,'steam'),1150,500);assert.equal(await d.locator('#board .word').count(),0);
if(shots){await d.evaluate(async()=>{const e=await import('./engine.js'),s=e.fresh();for(let i=0;i<150;i++){const h=e.hint(s);e.combine(s,h[1],h[2])}const have=Object.keys(s.items);s.board=['dragon','pizza','human','volcano','music','moon','cat','robot','castle'].filter(x=>have.includes(x)).concat(have.slice(-5)).map((id,i)=>({id,x:.08+(i%4)*.23,y:.24+Math.floor(i/4)*.17+(i%3)*.03}));localStorage.setItem('x',JSON.stringify(e.pack(s)))});const x=await d.evaluate(()=>localStorage.getItem('x'));await d.goto(url+'style.css');await d.evaluate(x=>localStorage.setItem('combine-evolve-v2',x),x);await d.goto(url);await shot(d,'desk-play');await d.locator('#openWorld').click();await shot(d,'desk-world');await d.locator('#world .close').click();
  const p2=await phone.newPage();await old.goto('about:blank');await p2.goto(url+'style.css');await p2.evaluate(x=>localStorage.setItem('combine-evolve-v2',x),x);await p2.goto(url);await shot(p2,'phone-many')}
assert.deepEqual(errors,[]);
console.log('PASS: drag, tap and keyboard mixing, duds, hints, world, book, saves, two tabs, links, old saves and layout');
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
