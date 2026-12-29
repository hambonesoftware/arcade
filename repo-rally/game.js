import {roadProfile,centre,passingWidth,underDeck,bypassAt,tunnelAt,LIMIT,streetAt,slipAt,routeLine,STREET_LIMIT} from './route.js';
import {newRun,nextRun,advance,row,maybeSpawnCooldown,zoneAt,HEAT_NAMES,clamp} from './core.js';
import {installSound} from './sound.js';
import {measure} from './bench.js';
import {garages,stockAt,offer,spec} from './stock.js';
import {makeRadio} from './radio.js';
import {dread,makeHeart,clockText,STRIKES} from './pressure.js';
import {bridgeOf,gapOf} from './setpieces.js';
import {CLOSING} from './manhunt.js';
import {makeRenderer} from './render.js';
import {arrival} from './arrival.js';
import {rallyStart,depart,driveLeg,routeHint,destination,installPart,goBack,legTime,garageSignal,signalColors} from './rally.js';
import {loadBest,record,timeText} from './records.js';
import {views} from './camera.js';
const $=id=>document.getElementById(id);
const canvas=$('world');
const renderer=makeRenderer(canvas);
const sound=installSound($('sound'));
const crew=makeRadio();
let assist=matchMedia('(pointer: coarse)').matches;
const assistBtn=$('assist');
function showAssist(){
 assistBtn.textContent=assist?'Assist on':'Assist off';
 assistBtn.setAttribute('aria-pressed',String(assist));
}
showAssist();
assistBtn.onclick=()=>{assist=!assist;showAssist();assistBtn.blur();};
const viewBtn=$('view');
let view=views[0];
try{
 const saved=localStorage.getItem('repo-rally-view');
 if(views.includes(saved))view=saved;
}catch{}
function showView(){
 viewBtn.querySelector('span').textContent=view;
 viewBtn.setAttribute('aria-label','Camera: '+view+'. Switch view');
}
function cycleView(){
 view=views[(views.indexOf(view)+1)%views.length];
 showView();
 try{localStorage.setItem('repo-rally-view',view);}catch{}
}
showView();
viewBtn.onclick=()=>{cycleView();viewBtn.blur();};
// 'rally' stops at the hideouts; 'free' is one long drive. The menu picks, or the address can
// (?rally, ?free).
const asked=new URLSearchParams(location.search);
// Some private windows throw on any use of storage.
let storage={getItem:()=>null,setItem(){}};
try{storage=localStorage;}catch{}
const best=loadBest(storage);
let kind=asked.has('free')?'free':'rally',runLoop=null;
const fresh=()=>kind==='free'?newRun():depart(rallyStart());
let state=fresh();
let last=0,mode='menu',keys=new Set(),pointer=null,drag=0,curZone=zoneAt(0).id;
let slow=0;            // real seconds of slow motion left (takedown cam)
let watch=0;           // real seconds the mirror stays enlarged, to watch a breaker come down
function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;renderer.resize(w,h);}
window.addEventListener('resize',resize);resize();
function seed(){for(let z=10;z<70;z+=9)row(state,z);state.next=72;}
const opening=arrival();
let parked=null;          // the car standing still, for the menu and the opening
document.addEventListener('visibilitychange',()=>{last=0;if(document.hidden)pause();});

// --- input: steer with arrows / A D / drag, brake with down / S, nitro with Shift / up / W,
// handbrake drift with Space, change camera with V, look back with C (or hold the mirror)
const KEYMAP={arrowleft:'left',a:'left',arrowright:'right',d:'right',arrowdown:'brake',s:'brake',
 shift:'nitro',arrowup:'nitro',w:'nitro',n:'nitro',c:'look',x:'coast'};
document.addEventListener('keydown',e=>{
 const k=KEYMAP[e.key.toLowerCase()];
 if(mode==='stop'){
  if(!e.repeat&&state.rally.bayTime<2.25&&['Enter','Space','Escape'].includes(e.code)){e.preventDefault();finishArrival();return;}
  // A focused Fit button must get its native Enter/Space activation.
  if(e.target.closest?.('#upgrades,#fit,#tools')&&!['ArrowLeft','ArrowRight'].includes(e.code))return;
  if(e.target===inspect&&['Enter','Space'].includes(e.code))return;
  if(e.code==='ArrowLeft'||e.code==='ArrowRight'){e.preventDefault();state.rally.orbit+=e.code==='ArrowLeft'?-.18:.18;return;}
  if(!e.repeat&&['Enter','Space'].includes(e.code)){e.preventDefault();leaveStop();}
  return;
 }
 if(['menu','paused','won'].includes(mode)){
  // A key still held down from driving must not press the button that just appeared.
  if(e.repeat){e.preventDefault();return;}
  if(mode==='paused'&&(e.code==='Escape'||e.code==='KeyP')){e.preventDefault();resume();}
  return;
 }
 if(opening.active){
  if(k||['Enter','Space','Escape'].includes(e.code)){
   e.preventDefault();
   opening.finish();
  }
  return;
 }
 if(e.code==='KeyV'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
  if(!e.repeat&&mode==='play')cycleView();
  return;
 }
 if((e.code==='Escape'||e.code==='KeyP')&&mode==='play'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();pause();return;}
 if(k){keys.add(k);if(e.key.startsWith('Arrow'))e.preventDefault();}
 // not on a key you were still holding when they got you
 if((e.key==='Enter'||e.code==='Space')&&mode==='busted'&&e.target!==$('bustMenu')){e.preventDefault();if(!e.repeat)continueRun();return;}
 if(e.code==='Space'&&e.target!==$('sound')&&e.target!==assistBtn&&e.target!==viewBtn&&e.target!==$('pauseBtn')){e.preventDefault();keys.add('drift');}
});
document.addEventListener('keyup',e=>{
 const k=KEYMAP[e.key.toLowerCase()];if(k)keys.delete(k);
 if(e.code==='Space')keys.delete('drift');
});
function steerTouch(e){
 const x=(e.clientX-canvas.clientWidth/2)/(canvas.clientWidth*.31);
 const a=clamp((Math.abs(x)-.055)/.945,0,1);
 drag=Math.sign(x)*a*(.64+.36*a);
}
canvas.addEventListener('pointerdown',e=>{pointer=e.pointerId;canvas.setPointerCapture(pointer);steerTouch(e);});
canvas.addEventListener('pointermove',e=>{if(pointer===e.pointerId)steerTouch(e);});
for(const ev of ['pointerup','pointercancel'])canvas.addEventListener(ev,e=>{if(pointer===e.pointerId){pointer=null;drag=0;}});
// Hold-buttons: the mirror (look back) and the touch pedals.
const held=new Map();
function holdButton(el,key){
 el.addEventListener('pointerdown',e=>{e.preventDefault();el.setPointerCapture(e.pointerId);held.set(e.pointerId,key);keys.add(key);el.classList.add('down');});
 for(const ev of ['pointerup','lostpointercapture','pointercancel'])el.addEventListener(ev,e=>{
  if(held.get(e.pointerId)!==key)return;
  held.delete(e.pointerId);
  if(![...held.values()].includes(key)){keys.delete(key);el.classList.remove('down');}
 });
}
holdButton($('mirror'),'look');
holdButton($('brakeBtn'),'brake');
holdButton($('nitroBtn'),'nitro');
function letGoOfEverything(){
 keys.clear();held.clear();drag=0;pointer=null;last=0;
 for(const id of ['mirror','brakeBtn','nitroBtn'])$(id).classList.remove('down');
}
window.addEventListener('blur',letGoOfEverything);
function input(){
 return {assist,throttle:keys.has('coast')?0:1,wetness:renderer.wetness,steer:clamp((keys.has('right')?1:0)-(keys.has('left')?1:0)+drag,-1,1),brake:keys.has('brake'),nitro:keys.has('nitro'),drift:keys.has('drift')};
}

// --- messages
function toast(text,cls,ms=900){const el=$('toast');el.textContent=text;el.className=cls||'';el.style.opacity=1;clearTimeout(toast.t);toast.t=setTimeout(()=>el.style.opacity=0,ms);}
function banner(title,sub,cls,ms=2600){
 const el=$('banner');el.querySelector('b').textContent=title;el.querySelector('small').textContent=sub;
 el.className='show '+(cls||'');clearTimeout(banner.t);banner.t=setTimeout(()=>el.className='',ms);
}
// --- the repo crew's radio: a caption for everyone, a voice when sound is on
let greeted=false,clock=0,statusT=11,inTunnel=false,heatSaid=1,boxed=false;
function radio(kind){
 const line=crew(kind,zoneAt(state.distance).id,clock);
 if(!line)return;
 const el=$('radio');el.querySelector('b').textContent=line.who;el.querySelector('span').textContent=line.text;
 el.classList.toggle('boss',line.who==='THE BOSS');el.classList.add('show');
 clearTimeout(radio.t);radio.t=setTimeout(()=>el.classList.remove('show'),(line.secs+1.4)*1000);
 sound.speak(line);
}
// Chatter that follows the chase rather than a single event.
function chatter(dt){
 clock+=dt;
 const chased=state.mode==='pursuit';
 // The first few seconds on the road: say how a chase starts.
 if(!greeted&&clock>1.2){greeted=true;if(!chased&&!state.rally)toast(fmt(state.due.amount)+' due in '+clockText(state.due.total)+' • Nitro past a cruiser or camera to start a chase','hint',5500);}
 const tunnel=!!tunnelAt(state.distance)||underDeck(state.distance,state.x);
 if(tunnel&&!inTunnel&&chased)radio('tunnel');
 inTunnel=tunnel;
 const level=Math.floor(state.heat);
 if(level>heatSaid&&chased)radio('heat');
 heatSaid=level;
 if(state.bust>.45&&!boxed)radio('boxed');
 boxed=state.bust>(boxed?.1:.45);
 statusT-=dt;
 if(statusT<0){statusT=9+Math.random()*7;if(chased)radio('status');}
}
let bustedAt=-1e9;
const marks=n=>'<b>'+'✕'.repeat(n)+'</b>'+'✕'.repeat(STRIKES-n);
function showBusted(e){
 mode='busted';bustedAt=performance.now();flashT=1;
 const box=$('bustedOverlay'),out=e.impounded;
 box.classList.toggle('out',out);box.setAttribute('aria-label',out?'Impounded':'Busted');
 box.querySelector('h2').textContent=out?'IMPOUNDED!':'BUSTED!';
 $('bustStrikes').innerHTML=marks(e.strikes);
 $('bustFine').textContent=fmt(e.fine);$('bustLost').textContent=fmt(e.lost);
 $('bustNote').textContent=out?`Run over: ${state.payments} payment${state.payments===1?'':'s'} made, ${fmt(state.banked)} paid off, ${state.takedowns} cop${state.takedowns===1?'':'s'} wrecked`
  :e.strikes===STRIKES-1?'One more and the car is impounded. Make a payment on time to clear a strike.':'Three strikes and the car is impounded.';
 $('bustGo').textContent=out?'Play again':'Back on the road';$('bustMenu').hidden=!out;
 box.style.display='flex';
}
const fmt=n=>Math.max(0,Math.round(n)).toLocaleString();
function continueRun(){
 // a moment to read it, so a stray tap or key doesn't skip the screen
 if(mode!=='busted'||performance.now()-bustedAt<700)return;
 if(state.impounded){begin(kind);return;}
 state=state.rally?depart(goBack(state,Math.max(1,state.heat-1.5)),state):nextRun(state);
 seed();mode='play';$('bustedOverlay').style.display='none';heatSaid=Math.floor(state.heat);
}
$('bustedOverlay').addEventListener('click',continueRun);
$('bustMenu').addEventListener('click',e=>{e.stopPropagation();if(performance.now()-bustedAt>=700)toMenu();});

// --- the menu, pause and results
const SHEETS=['menu','pause','results'];
let sheetAt=0;
function showSheet(id){
 for(const other of SHEETS)$(other).hidden=other!==id;
 $('hud').inert=!!id;
 // pausing leaves the road and its gauges in view behind the panel
 $('hud').style.visibility=id&&id!=='pause'?'hidden':'';
 sheetAt=performance.now();
 if(id)$(id).querySelector('.go').focus({preventScroll:true});
}
// A tap or key meant for the road shouldn't press a button that has only just appeared.
const settled=()=>performance.now()-sheetAt>=450;
const bestText=k=>[best[k]?.run&&'Best run '+timeText(best[k].run),best[k]?.loop&&'Best loop '+timeText(best[k].loop)].filter(Boolean).join(' · ');
function begin(next){
 kind=next;state=fresh();runLoop=null;
 document.body.classList.toggle('guided',!!state.rally);renderer.reframe();
 $('bustedOverlay').style.display='none';$('stop').hidden=true;$('banner').className='';$('radio').classList.remove('show');$('toast').style.opacity=0;
 letGoOfEverything();seed();
 slow=watch=flashT=clock=0;statusT=11;greeted=inTunnel=boxed=false;heatSaid=1;curZone=zoneAt(state.distance).id;
 mode='play';showSheet(null);sound.hold(false);
 opening.begin(state.debt);
 parked=opening.active?{...state,speed:0,objects:[opening.car]}:null;
}
function toMenu(){
 state=fresh();parked={...state,speed:0,objects:[]};mode='menu';
 $('bustedOverlay').style.display='none';
 letGoOfEverything();sound.hold(false);
 for(const k of ['rally','free'])$('best-'+k).textContent=bestText(k);
 showSheet('menu');
}
function pause(){
 if(mode!=='play'||opening.active||state.won||state.busted)return;
 mode='paused';letGoOfEverything();sound.hold(true);
 $('pauseInfo').textContent=(kind==='free'?'Free Drive':'Hideout Rally')+' · '+timeText(state.played)+' · '+fmt(state.debt)+' acorns to go';
 showSheet('pause');
}
function resume(){
 if(mode!=='paused')return;
 mode='play';last=0;showSheet(null);sound.hold(false);
}
function showResults(){
 mode='won';letGoOfEverything();
 const run=record(storage,best,kind,'run',state.played),rows=[
  ['Your time',timeText(state.played),run.isBest?'New best!':'Best '+timeText(run.before)]];
 if(runLoop)rows.push(['Fastest loop',timeText(runLoop.time),runLoop.isBest?'New best!':'Best '+timeText(best.rally.loop)]);
 rows.push(['Cops wrecked',state.takedowns],['Clean escapes',state.escapes],['Times busted',state.busts],['Top Heat',Math.min(5,Math.floor(state.peakHeat))+' of 5']);
 $('resultRows').replaceChildren(...rows.map(([name,value,note])=>{
  const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
  dt.textContent=name;dd.textContent=value;
  if(note){const small=document.createElement('small');small.textContent=note;small.classList.toggle('best',note==='New best!');dd.append(small);}
  row.append(dt,dd);return row;
 }));
 showSheet('results');
}
// A loop of the island counts for the record even if the run doesn't end well.
function loopDone(time){
 const {isBest}=record(storage,best,'rally','loop',time);
 if(!runLoop||time<runLoop.time)runLoop={time,isBest:isBest||!!runLoop?.isBest};
 return isBest;
}
for(const b of document.querySelectorAll('[data-start]'))b.onclick=()=>begin(b.dataset.start);
for(const b of document.querySelectorAll('[data-menu]'))b.onclick=()=>{if(settled())toMenu();};
$('again').onclick=()=>{if(settled())begin(kind);};
$('restart').onclick=()=>begin(kind);
$('resume').onclick=resume;
$('pauseBtn').onclick=pause;
// Paint is cosmetic and persists independently of this run's parts.
const colours={'Canyon red':'#ce161d','Lagoon blue':'#009ada','Honey gold':'#ffa827','Pine green':'#078363','Pearl white':'#f2f4ea','Graphite':'#303643'};
const finishes={body:'Canyon red',stripes:'Pearl white'};
let channel='body';
const paintKey=key=>key==='body'?'repo-rally-paint':'repo-rally-stripes';
function showPaint(){
 const stripes=channel==='stripes';
 $('channel').textContent=stripes?'Stripes':'Body';
 $('channel').setAttribute('aria-pressed',String(stripes));
 for(const b of $('paints').children)b.setAttribute('aria-pressed',String(b.title===finishes[channel]));
}
$('channel').onclick=()=>{channel=channel==='body'?'stripes':'body';showPaint();};
for(const [name,hex] of Object.entries(colours)){
 const b=document.createElement('button');
 b.type='button';b.title=name;b.setAttribute('aria-label',name);b.style.setProperty('--paint',hex);
 b.onclick=()=>{
  finishes[channel]=name;
  renderer.paint(hex,channel);
  try{storage.setItem(paintKey(channel),name);}catch{}
  showPaint();
 };
 $('paints').append(b);
}
for(const key of Object.keys(finishes)){
 try{
  const saved=storage.getItem(paintKey(key));
  if(Object.hasOwn(colours,saved))finishes[key]=saved;
 }catch{}
 renderer.paint(colours[finishes[key]],key);
}
showPaint();
function updateTools(){
 const r=state.rally;
 $('detail').setAttribute('aria-pressed',String(r.detail));
 $('detail').textContent=r.detail?'Full car':'Zoom';
 $('compare').hidden=!r.preview;
 $('compare').setAttribute('aria-pressed',String(r.before));
 $('compare').textContent=r.before?'After':'Before';
}
$('detail').onclick=()=>{state.rally.detail=!state.rally.detail;updateTools();};
$('compare').onclick=()=>{
 const r=state.rally;
 r.before=!r.before;
 r.fitTime=1;
 updateTools();
 $('fit').disabled=r.before;
 $('fit').textContent=r.before?'Viewing current build':fitLabel(r.preview);
};
let spinStart;
function finishArrival(){
 state.rally.bayTime=2.25;
 $('skipBay').hidden=true;
 $('stop').hidden=false;
 $('depart').focus({preventScroll:true});
}
$('skipBay').onclick=finishArrival;
const inspect=$('inspect');
inspect.onpointerdown=e=>{
 inspect.setPointerCapture(e.pointerId);
 spinStart={x:e.clientX,angle:state.rally.orbit};
};
inspect.onpointermove=e=>{
 if(inspect.hasPointerCapture(e.pointerId))state.rally.orbit=spinStart.angle+(e.clientX-spinStart.x)*.014;
};
inspect.onclick=e=>{if(!e.detail)state.rally.orbit+=Math.PI/3;};
// Turn the car so you can see where the part goes.
const FACE={engine:2.55,exhaust:3.0,turbo:2.75,tyres:.55,brakes:.55,suspension:.55,runflat:.55,aero:.35,nitro:2.2,gearbox:1.9,blackout:-.15,ram:-.25,riptide:.5,scrambler:2.4};
function fitLabel(id){return 'Fit '+offer(id,state.parts[id]).name.replace(/^[A-Z](?=[a-z])/,c=>c.toLowerCase());}
function garage(){
 const {result,target,preview}=state.rally,{missed,installed}=result;
 const tray=$('upgrades');
 tray.hidden=inspect.hidden=$('tools').hidden=$('spec').hidden=!!missed;
 $('comparison').hidden=!!missed||!preview&&!installed;
 updateTools();
 $('fit').hidden=!!missed||!!installed||!preview;
 $('workshop').classList.toggle('missed',!!missed);
 $('depart').classList.toggle('second',!$('fit').hidden);
 tray.replaceChildren();
 if(missed)return;
 const stock=stockAt(target.id).map(id=>offer(id,state.parts[id]));
 const prompt=document.createElement('strong'),done=installed&&offer(installed,state.parts[installed]-1);
 prompt.textContent=done?done.name+' fitted':stock.every(o=>o.sold)?'You own everything we make':'Choose one free upgrade';
 tray.append(prompt);
 for(const o of stock){
  const b=document.createElement('button'),level=state.parts[o.id]||0,shown=o.id===installed?offer(o.id,level-1):o;
  b.type='button';b.dataset.part=o.id;b.disabled=!!installed||o.sold;
  b.classList.toggle('signature',o.signature);b.classList.toggle('fitted',o.id===installed);
  b.setAttribute('aria-pressed',String(o.id===preview&&!installed));
  const add=(tag,cls,text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;b.append(e);return e;};
  add('i','pic').style.setProperty('--xy',(shown.icon%6)*20+'% '+Math.floor(shown.icon/6)*20+'%');
  add('span','line',o.id===installed?'Installed':o.sold?'Owned':o.signature?'Exclusive':o.line+' / '+shown.next);
  add('b','',shown.name);
  add('small','',shown.effect);
  const pips=add('span','pips');
  for(let n=1;n<=o.max;n++){const p=document.createElement('i');p.className=n<=level?'on':n===level+1&&o.id===preview?'next':'';pips.append(p);}
  b.onclick=()=>tryOn(o.id);
  tray.append(b);
 }
 const was=spec(state.parts),will=preview&&!installed?spec({...state.parts,[preview]:(state.parts[preview]||0)+1}):was;
 const label=document.createElement('strong');
 label.textContent='BUILD PROGRESS   /   DRAG TO ROTATE';
 $('spec').replaceChildren(label,...was.map(([name,v],i)=>{
  const row=document.createElement('div'),bar=document.createElement('i');
  row.textContent=name;bar.style.setProperty('--was',v);bar.style.setProperty('--will',will[i][1]);
  row.append(bar);return row;
 }));
 if(preview||installed){
  const id=preview||installed,level=state.parts[id]||0;
  const [metric,from]=measure(id,installed?{...state.parts,[id]:level-1}:state.parts);
  const [,to]=measure(id,installed?state.parts:{...state.parts,[id]:level+1});
  const line=[metric,from,to].map((text,i)=>{
   const item=document.createElement(i===2?'b':'span');item.textContent=text;return item;
  });
  $('comparison').replaceChildren(...line);
 }
 $('fit').disabled=false;
 if(preview&&!installed)$('fit').textContent=fitLabel(preview);
}
// Tap a part to see it on the car, then fit it.
function tryOn(id){
 if(state.rally.result.installed||state.rally.preview===id&&!state.rally.before)return;
 state.rally.preview=id;
 state.rally.before=false;
 state.rally.fitTime=calm?1:0;
 state.rally.orbit=FACE[id]||0;
 sound.service('try');
 garage();
 $('upgrades').querySelector(`[data-part="${id}"]`).focus({preventScroll:true});
}
$('fit').onclick=()=>{
 const id=state.rally.preview;
 if(state.rally.before)return;
 if(!installPart(state,id))return;
 state.rally.preview=null;
 state.rally.fitTime=calm?1:0;
 sound.service('fit');
 garage();$('depart').focus({preventScroll:true});
};
function showStop(){
 const {target,result,save}=state.rally;
 const {missed,paid,fast,bonus}=result;
 mode='stop';
 state.rally.before=state.rally.detail=false;
 state.rally.preview=null;
 state.rally.orbit=0;
 state.rally.bayTime=missed||calm?2.25:0;
 state.rally.fitTime=1;
 $('bayCode').textContent=missed?'ROUTE RECOVERY':'0'+target.id+'  /  '+garages[target.id].craft.toUpperCase();
 garage();
 $('hud').style.visibility='hidden';
 $('hud').inert=true;
 keys.clear();drag=0;pointer=null;slow=watch=0;
 $('stopTitle').textContent=missed?'Missed the exit':target.hideout;
 $('stopResult').textContent=missed?'Take '+target.name+' on the '+(target.side<0?'left.':'right.'):
  !save.leg?'Beat '+destination(result.save).par+' seconds for 500 extra acorns. Lose the crew to stop.':
  (bonus?'You hid from the crew! ':'')+
  (result.lap?'Island loop in '+timeText(result.lapTime)+(loopDone(result.lapTime)?', your best yet':'')+' · '+(save.fast+Number(fast))+'/5 on time':
  (fast?'Beat the clock! ':'Safe inside. ')+result.time.toFixed(1)+'s / '+target.par+'s')+' · '+fmt(paid)+' paid off';
 const next=destination(result.save);
 $('nextTurn').textContent=(next.side<0?'↖ Left exit':'Right exit ↗')+' · '+(next.turn-result.save.from)+' m · '+next.name;
 $('depart').textContent=(missed?'Retry':'Race to')+' '+next.hideout+' ›';
 if(state.rally.bayTime<2.25){
  $('skipBay').hidden=false;
  $('skipBay').focus({preventScroll:true});
  sound.service('shutter');
 }else finishArrival();
}
function leaveStop(){
 if(mode!=='stop'||state.rally.bayTime<2.25)return;
 state=depart(state.rally.result.save,state);
 $('stop').hidden=true;
 $('hud').style.visibility='';
 $('hud').inert=false;
 keys.clear();last=0;mode='play';curZone=zoneAt(state.distance).id;
 heatSaid=Math.floor(state.heat);boxed=inTunnel=false;
 seed();
}
$('depart').onclick=leaveStop;

const SAY={
 passed:e=>e.lap?null:['CAN’T STOP — LOSE THEM FIRST'+(e.bounty?'  +'+e.bounty:''),'bad',1700],
 bypass:()=>['BYPASS!  +NITRO','good',950],
 takedown:e=>[(e.cause==='breaker'?'CRUSHED! +':'TAKEDOWN! +')+e.bounty,'good',1300],
 break:e=>[e.chased?'PURSUIT BREAKER!':'TIMBER!','good',1300],
 pitTry:()=>['PIT INCOMING!','bad',900],
 pit:()=>['SPUN! STEER INTO IT','bad',1100],
 pitSaved:()=>['CAUGHT IT!','good'],
 boxin:()=>['BOXED IN! SWING INTO THEM','bad',1700],
 tactic:e=>e.name==='wall'?['ROLLING ROADBLOCK','bad',1300]:null,
 ambush:()=>['UNIT WAITING AHEAD','bad',1200],
 barrier:()=>['Barrier smashed',''],
 roadblock:()=>['Roadblock cleared +150','good'],
 roadblockAhead:()=>['ROADBLOCK AHEAD','bad',1400],
 bruiserAhead:()=>['BRUISER INBOUND — DODGE!','bad',1500],
 dodge:()=>['Bruiser dodged +120','good'],
 spiked:()=>['TIRES POPPED!','bad',1300],
 tiresFixed:()=>['Tires patched','good'],
 nearMiss:()=>['Near miss! +nitro','good'],
 crash:e=>e.impact>8?['CRASH!','bad']:null,
 waveOver:e=>[(e.cleared?'WAVE WRECKED! +':'WAVE '+e.n+' SURVIVED  +')+e.bounty+'  +nitro','good',1700],
 waveWarn:e=>['WAVE '+e.n+': '+e.label+' INBOUND','bad',2600],
 waveHit:()=>['HERE THEY COME!','bad',1100],
 gateAhead:()=>['GATE CLOSING — GO!','bad',1700],
 gateThrough:e=>[(e.tight?'JUST IN TIME! +':'THROUGH THE GATE  +')+e.bounty,'good',1500],
 gateSmash:()=>['SMASHED THE GATE!','bad',1200],
 bridgeUp:()=>['BRIDGE GOING UP — FLOOR IT!','bad',2400],
 jump:e=>['JUMP!'+(e.bounty?'  +'+e.bounty:''),'good',1500],
 bridgeShut:()=>['TOO LATE — BRIDGE IS UP','bad',1600],
 bridgeCut:e=>[(e.count>1?e.count+' COPS':'A COP')+' STRANDED!','good',1700],
 hide:()=>['Hidden!','good'],
 hideFail:()=>['Too close to hide!','bad'],
 copter:()=>['REPO COPTER INBOUND','bad',1500],
 patrol:e=>e.o?.role==='search'?['CRUISER SWEEPING UP BEHIND','bad',1500]:['Patrol ahead — pass wide','bad',1500],
 dueSoon:e=>[e.left+' SECONDS TO PAY',e.left>30?'':'bad',1300],
 dueReady:()=>['ENOUGH TO PAY — LOSE THEM!','good',1900],
 closeCall:e=>['CLOSE CALL! +'+e.bounty+'  +nitro','good',1500],
 camera:e=>['SPEED TRAP '+e.kmh+' KM/H  +'+e.bounty,'good',1500],
 street:e=>[e.name.toUpperCase(),'',1200],
 barrels:()=>['CRASH BARRELS!','bad',1000],
 coin:e=>['+'+e.o.value+' paid off!','good'],
 drift:e=>['DRIFT '+e.time.toFixed(1)+'s'+(e.bounty?'  +'+e.bounty:'')+'  +nitro','good',1100],
 wall:e=>e.impact>7?['WALL!','bad',700]:null,
};

// --- radar: you at the centre, ahead is up
const radarEl=$('radar'),radar=radarEl.getContext('2d');
function drawRadar(s){
 const W=radarEl.width,H=radarEl.height,cx=W/2,cy=H*.6,R=W*.48,kz=R/70,kx=W*.043;
 radar.clearRect(0,0,W,H);
 radar.save();radar.beginPath();radar.arc(cx,cy,R,0,7);radar.clip();
 radar.fillStyle='rgba(20,28,16,.62)';radar.fillRect(0,0,W,H);
 const profile=roadProfile(s.distance);
 const signal=garageSignal(s);
 const trackX=z=>cx+centre(profile,z).x*kz*.68;
 const xAt=(x,z)=>trackX(z)+(x-s.x)*kx*.78;
 for(let z=-65;z<85;z+=2){
  const y=Math.round(cy-z*kz), height=Math.round(cy-(z-2)*kz)-y, cut=bypassAt(s.distance+z);
  radar.fillStyle=tunnelAt(s.distance+z)?'rgba(129,209,224,.28)':'rgba(255,248,220,.14)';
  const left=passingWidth(s.distance+z,-1),right=passingWidth(s.distance+z,1);
  radar.fillRect(xAt(-LIMIT-left,z),y,(2*LIMIT+left+right)*kx*.78,height);
  if(underDeck(s.distance+z,-7)){
   radar.fillStyle='rgba(129,209,224,.45)';
   radar.fillRect(xAt(-LIMIT-left,z),y,left*kx*.78,height);
  }
  const st=streetAt(s.distance+z),slip=slipAt(s.distance+z);
  if(slip||st){
   radar.fillStyle=s.rally?signalColors[signal]+'a0':'rgba(255,214,120,.42)';
   if(slip)radar.fillRect(xAt(slip.street.side*LIMIT,z),y,slip.street.side*slip.width*kx*.78,height);
   if(st)radar.fillRect(xAt(routeLine(st.street.id,s.distance+z)-STREET_LIMIT,z),y,2*STREET_LIMIT*kx*.78,height);
  }
  if(cut){
   radar.fillStyle='rgba(69,255,178,.55)';
   radar.fillRect(xAt(cut.side*LIMIT,z),y,cut.side*cut.width*kx*.78,height);
  }
 }
 radar.strokeStyle='rgba(255,248,220,.16)';radar.lineWidth=2;
 for(const r of [.33,.66,1]){radar.beginPath();radar.arc(cx,cy,R*r,0,7);radar.stroke();}
 const sweep=performance.now()/500;
 radar.fillStyle='rgba(160,255,120,.1)';radar.beginPath();radar.moveTo(cx,cy);radar.arc(cx,cy,R,sweep,sweep+.6);radar.fill();
 for(const o of s.objects){
  let col=null,r=W*.03;
  if(o.type==='pursuer'){col=o.wrecked||o.role==='off'?'#7d6e64':o.role==='patrol'||o.role==='search'||o.role==='parked'?'#ffb21f':o.flies?'#ff6ad0':'#ff4a3a';if(o.flies||o.kind!=='nephew')r*=1.35;}
  else if(o.type==='blockvan'||o.type==='spikes')col='#ff9a2a';
  else if(o.type==='traffic')col='rgba(255,255,255,.6)';
  else if(o.type==='camera'&&!o.done)col='#7fd0ff';
  else if(o.type==='cooldown'){col='#8cff6a';r*=1.3;}
  if(o.type==='breaker'&&!o.broken){       // a pursuit breaker worth steering for
   const bx=xAt(o.x,o.z),by=cy-o.z*kz,q=W*.045;
   radar.fillStyle='#ffd23a';radar.beginPath();radar.moveTo(bx,by-q);radar.lineTo(bx+q,by+q*.8);radar.lineTo(bx-q,by+q*.8);radar.fill();
  }
  if(o.type==='gate'||o.type==='bridge'&&o.lift>0){   // something shutting across the road
   const half=o.type==='gate'?gapOf(o):0,y=cy-o.z*kz;
   radar.strokeStyle='#ff5a3a';radar.lineWidth=5;radar.beginPath();
   for(const side of [-1,1]){radar.moveTo(xAt(side*LIMIT,o.z),y);radar.lineTo(xAt(side*half,o.z),y);}
   radar.stroke();
  }
  if(!col)continue;
  radar.fillStyle=col;radar.beginPath();radar.arc(xAt(o.x,o.z),cy-o.z*kz,r,0,7);radar.fill();
 }
 radar.restore();
 radar.fillStyle='#fff6d9';radar.beginPath();radar.moveTo(cx,cy-7);radar.lineTo(cx+5,cy+6);radar.lineTo(cx-5,cy+6);radar.fill();
}

// --- the payment clock, and the fear of being caught
const heart=makeHeart(),calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
let ticked=0,wasSoon='';
function drawPressure(real){
 const d=state.due,soon=d.left<=10?'last':d.left<=30?'soon':'';
 $('dueClock').textContent=clockText(d.left);
 $('dueText').textContent=fmt(Math.min(d.amount,d.paid))+' / '+fmt(d.amount);
 $('duePaid').style.transform=`scaleX(${clamp(d.paid/d.amount,0,1).toFixed(3)})`;
 $('dueHand').style.transform=`scaleX(${clamp((d.paid+state.bounty)/d.amount,0,1).toFixed(3)})`;
 if(soon!==wasSoon){wasSoon=soon;$('dueBox').className='chip '+soon;}
 const sec=Math.ceil(d.left);
 if(mode==='play'&&sec!==ticked&&sec<=10&&sec>0)sound.tick(sec<=3);
 ticked=sec;
 $('strikes').innerHTML=marks(state.strikes);
 // red closing in from the edges, on the beat of the heart you can hear
 const fear=dread(state,mode),{beat,pulse}=heart(real,fear),el=$('danger');
 if(beat)sound.heartbeat(fear);
 const red=fear*(calm?.7:.55+.45*pulse);
 el.style.display=red>.01?'block':'none';el.style.opacity=red.toFixed(3);
 const n=fear>0&&state.counted?4-state.counted:0,count=$('count');
 if(count.textContent!==(n?String(n):'')){count.textContent=n||'';if(n&&!calm){count.style.animation='none';void count.offsetWidth;count.style.animation='';}}
 $('meter').classList.toggle('grabbed',fear>0);
}

// How far to the gate, and how long until it shuts. While you are being hunted, that is the race.
function drawSeal(){
 const c=state.cordon,el=$('evadeLabel');
 let text='EVADE',late=false,shutting=false;
 if(state.mode==='cooldown'&&c){
  const far=Math.max(0,c.at-state.distance);
  text='GATE '+Math.round(far)+' m · '+Math.max(0,c.left).toFixed(1)+'s';
  late=far/Math.max(.1,c.left)>33;shutting=c.left<CLOSING;
 }
 if(el.textContent!==text)el.textContent=text;
 $('meter').classList.toggle('late',late);$('meter').classList.toggle('shutting',shutting);
 // a bell while anything is closing on you
 const b=bridgeOf(state),ringing=mode==='play'&&!state.won&&(shutting||b?.phase==='rising'||state.objects.some(o=>o.type==='gate'&&o.use==='chase'&&!o.passed&&o.z>0));
 const beat=ringing?Math.floor(performance.now()/(late||shutting?250:420)):0;
 if(ringing&&beat!==rung)sound.tick(late||shutting);
 rung=beat;
}
let rung=0;

let flashT=0;
function loop(now){
 if(renderer.interrupted){last=0;requestAnimationFrame(loop);return;}
 const real=last?clamp((now-last)/1000,0,.12):0;last=now;
 if(opening.active){
  opening.update(loop.shown?real:0);
  // Pull away from the curb after the final shot. Skipping keeps the rolling start.
  if(!opening.active)state.speed=0;
 }
 if(mode!=='paused'){slow=Math.max(0,slow-real);watch=Math.max(0,watch-real);}
 const dt=real*(slow>0?.35:1);
 if(mode==='stop'){
  const r=state.rally;
  if(r.bayTime<2.25){
   r.bayTime+=real;
   if(r.bayTime>=2.25)finishArrival();
  }
  r.fitTime=Math.min(1,r.fitTime+real/1.16);
 }
 if(!opening.active&&mode==='play'&&!state.won){
  const events=[];
  const steps=Math.ceil(dt*60),inp=input();
  for(let i=0;i<steps;i++)events.push(...(state.rally?driveLeg:advance)(state,dt/steps,inp));
  while(state.next-state.distance<60){row(state,state.next-state.distance);state.next+=10;}
  maybeSpawnCooldown(state);
  for(const e of events){
   if(e.kind==='stop'){showStop();continue;}
   sound.event(e);
   radio(e.kind==='tactic'?e.name:e.kind==='spotted'?(e.cause==='overdue'?'':e.cause||'spotted'):e.kind==='waveWarn'?({box:'waveBox',wall:'waveWall'}[e.name]||e.name):e.kind==='street'&&state.mode==='pursuit'?(e.followed?'followed':'missed'):e.kind==='count'?'count'+e.n:e.kind==='dueSoon'?'due'+e.left:e.impounded?'impounded':e.kind);
   if(e.kind==='takedown')slow=Math.max(slow,.55);
   if(e.kind==='break'&&e.chased){slow=Math.max(slow,1.3);watch=2.3;}
   if(e.kind==='busted')showBusted(e);
   if(e.kind==='jump'){slow=Math.max(slow,.8);}
   if(e.kind==='gateThrough'&&e.tight)slow=Math.max(slow,.35);
   if(e.kind==='gateSmash'||e.kind==='bridgeShut')flashT=Math.max(flashT,.6);
   if(e.kind==='evaded')banner('LOST THEM','They are sealing the road: '+e.far+' m, '+Math.round(e.secs)+' seconds. Beat the gate or find a hedge','good',3600);
   if(e.kind==='escaped')banner('ESCAPED!',({gate:'Through before it shut. ',hidden:'They drove right past. ',street:'Round the back of the gate. '}[e.how]||'')+'+'+fmt(e.bounty)+' paid off your debt','good');
   if(e.kind==='paid')banner('PAYMENT MADE','With '+clockText(e.left)+' to spare'+(e.cleared?' — one strike cleared':'')+'. Next: '+fmt(state.due.amount)+' in '+clockText(state.due.left),'good',3600);
   if(e.kind==='overdue'){flashT=Math.max(flashT,.7);banner('PAYMENT MISSED','+'+fmt(e.interest)+' interest, and Heat is up','bad',3200);}
   if(e.kind==='spotted'&&e.cause!=='overdue')banner(e.cause==='speeding'?'CHASE ON!':'SPOTTED!',{speeding:'You flew past a parked repo cruiser',camera:'The speed camera called it in',
    rammed:'You hit a repo cruiser',crash:'A repo cruiser saw that crash',known:'They know that kart',found:'Their light picked you out',sealed:'Too slow — the road is sealed',smashed:'They heard that gate go'}[e.cause]||'The repo crew is on you','bad');
   if(e.kind==='passed'&&e.lap)banner('ISLAND LOOP '+timeText(e.lapTime),(loopDone(e.lapTime)?'Your best yet! ':'')+'+'+fmt(e.bounty)+' if you can lose them','',3200);
   if(e.kind==='won'){
    const {result}=state.rally||{};
    if(result?.lap)loopDone(result.lapTime);
    showResults();
   }
   if(e.kind==='crash'||e.kind==='spiked')flashT=Math.max(flashT,.6);
   if(e.kind==='wall')flashT=Math.max(flashT,Math.min(.6,e.impact*.05));
   const say=SAY[e.kind]?.(e);
   if(say)toast(say[0],say[1],say[2]);
  }
  const zone=zoneAt(state.distance);
  if(zone.id!==curZone){curZone=zone.id;toast(zone.name,'');if(state.mode==='pursuit')radio('zone');}
  if(mode==='play')chatter(dt);
 }
 flashT=Math.max(0,flashT-dt*2);
 $('flash').style.opacity=flashT*.35;
 const tail=state.objects.filter(o=>o.type==='pursuer'&&!o.wrecked&&!o.oncoming&&!o.apart&&o.role!=='parked'&&o.role!=='off'&&!(o.wait>0)&&o.z<0&&(!o.flies||!tunnelAt(state.distance+o.z))).sort((a,b)=>b.z-a.z)[0];
 if(!opening.active)$('gear').textContent=sound.frame(state,mode,slow>0,real,renderer.rain);
 const label=tail?(tail.flies?'Copter':tail.kind==='truck'?'Truck':tail.kind==='bruiser'?'Bruiser':'Cruiser')+' · '+Math.ceil(-tail.z)+' m':state.mode==='cooldown'?'Searching for you':state.mode==='patrol'?'Clear':'Out of sight';
 $('gap').textContent=label;
 $('gap').classList.toggle('close',!!tail&&-tail.z<tail.l+3);
 const heatPct=Math.min(1,state.heat/5),lvl=Math.min(5,Math.floor(state.heat));
 $('heatFill').setAttribute('y',String(70-heatPct*70));
 $('heatName').textContent=state.mode==='patrol'?(state.heat<1.6?'Cruising':'Laying low'):state.mode==='cooldown'?'Hunted':HEAT_NAMES[lvl];
 $('heatStars').innerHTML='<b>'+'★'.repeat(lvl)+'</b>'+'★'.repeat(5-lvl);
 $('heatBox').className='chip'+(heatPct>.6&&state.mode==='pursuit'?' hot':'');
 $('debtAmount').textContent=fmt(state.debt);
 $('leg').hidden=!state.rally||mode!=='play'||opening.active;
 if(!$('leg').hidden){
  const {target,save}=state.rally;
  const {phase,side,action,distance,signal}=routeHint(state);
  const leg=$('leg');
  if(leg.dataset.phase!==phase)leg.dataset.phase=phase;
  if(leg.dataset.side!==side)leg.dataset.side=side;
  if($('legTurn').textContent!==action)$('legTurn').textContent=action;
  if($('legDistance').textContent!==distance)$('legDistance').textContent=distance;
  if(leg.dataset.signal!==signal)leg.dataset.signal=signal;
  const spent=legTime(state);
  $('legName').textContent=signal==='blocked'?'Lose the crew':signal==='search'?'Avoid searchlights':target.hideout;
  $('legClock').textContent=save.leg&&signal==='safe'?' · '+(spent>target.par?'Over par':Math.ceil(target.par-spent)+'s'):'';
  document.body.classList.toggle('approach',phase!=='preview'&&phase!=='escape');
 }
 else document.body.classList.remove('approach');
 document.body.classList.toggle('patrol',state.mode==='patrol');
 $('bountyAmount').textContent=fmt(state.bounty);
 $('bountyRow').classList.toggle('live',state.bounty>0);
 drawPressure(real);drawSeal();
 // Busted / Evade meter, or the cooldown meter once they've lost you
 $('meter').dataset.mode=state.mode;
 $('bustFill').style.transform=`scaleX(${state.bust.toFixed(3)})`;
 $('evadeFill').style.transform=`scaleX(${(state.mode==='cooldown'?state.cool:state.evade).toFixed(3)})`;
 const kmh=Math.round(state.speed*3.6),sp=clamp(kmh/180,0,1);
 $('speed').textContent=kmh;
 $('gaugeArc').setAttribute('stroke-dasharray',(sp*100).toFixed(1)+' 100');
 $('nitroArc').setAttribute('stroke-dasharray',(state.nitro*100).toFixed(1)+' 100');
 $('nitroArc').classList.toggle('on',state.nitroOn);
 $('needle').setAttribute('transform','rotate('+(-120+sp*240).toFixed(1)+' 85 85)');
 $('nitroBtn').classList.toggle('empty',state.nitro<.05);
 drawRadar(state);
 const looking=mode==='play'&&keys.has('look');
 document.body.classList.toggle('looking',looking);
 if(document.body.classList.contains('watching')!==watch>0){document.body.classList.toggle('watching',watch>0);renderer.reframe();}
 try{
  if(opening.active)renderer.render(parked,dt,'arrival',false,false,opening.time);
  else if(mode==='menu')renderer.render(parked,real,mode,false,false,0,view);
  else renderer.render(state,mode==='stop'||mode==='paused'?0:dt,mode,looking,watch>0,0,view,real);
 }catch(error){
  // A driver can reset mid-compile before the contextlost event is dispatched.
  if(!renderer.interrupted)throw error;
 }
 if(renderer.interrupted){last=0;requestAnimationFrame(loop);return;}
 if(!loop.shown){loop.shown=true;window.__rrReady?.();}
 requestAnimationFrame(loop);
}
if(asked.has('free')||asked.has('rally'))begin(kind);else toMenu();
requestAnimationFrame(loop);
window.__repoRally={get state(){return state},get mode(){return opening.active?'arrival':mode},get audio(){return sound.debug},keys,continueRun,radio};
