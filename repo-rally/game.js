import {roadProfile,centre,passingWidth,underDeck,bypassAt,tunnelAt,LIMIT,streetAt,slipAt,routeLine,STREET_LIMIT} from './route.js';
import {newRun,advance,row,maybeSpawnCooldown,zoneAt,HEAT_NAMES,clamp} from './core.js';
import {installSound} from './sound.js';
import {makeRadio} from './radio.js';
import {makeRenderer} from './render.js';
import {arrival} from './arrival.js';
import {rallyStart,depart,driveLeg,routeHint,destination} from './rally.js';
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
let state=new URLSearchParams(location.search).has('free')?newRun():depart(rallyStart());
let last=0,mode='play',keys=new Set(),pointer=null,drag=0,curZone=zoneAt(0).id;
let slow=0;            // real seconds of slow motion left (takedown cam)
let watch=0;           // real seconds the mirror stays enlarged, to watch a breaker come down
function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;renderer.resize(w,h);}
window.addEventListener('resize',resize);resize();
function seed(){for(let z=10;z<70;z+=9)row(state,z);state.next=72;}
seed();
const opening=arrival();
const parked=opening.active?{...state,speed:0,objects:[opening.car]}:null;
document.addEventListener('visibilitychange',()=>{last=0;});

// --- input: steer with arrows / A D / drag, brake with down / S, nitro with Shift / up / W,
// handbrake drift with Space, change camera with V, look back with C (or hold the mirror)
const KEYMAP={arrowleft:'left',a:'left',arrowright:'right',d:'right',arrowdown:'brake',s:'brake',
 shift:'nitro',arrowup:'nitro',w:'nitro',n:'nitro',c:'look',x:'coast'};
document.addEventListener('keydown',e=>{
 const k=KEYMAP[e.key.toLowerCase()];
 if(mode==='stop'){
  if(!e.repeat&&['Enter','Space'].includes(e.code)){e.preventDefault();leaveStop();}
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
 if(k){keys.add(k);if(e.key.startsWith('Arrow'))e.preventDefault();}
 if((e.key==='Enter'||e.code==='Space')&&mode==='busted'){e.preventDefault();continueRun();return;}
 if(e.code==='Space'&&e.target!==$('sound')&&e.target!==assistBtn&&e.target!==viewBtn){e.preventDefault();keys.add('drift');}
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
window.addEventListener('blur',()=>{keys.clear();held.clear();drag=0;pointer=null;last=0;});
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
 if(!greeted&&clock>1.2){greeted=true;if(!chased)toast(state.rally?'Find the hideout • Take the glowing left exit':'Start a chase • Nitro past a cruiser or camera','hint',3400);}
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
const fmt=n=>Math.max(0,Math.round(n)).toLocaleString();
function continueRun(){
 if(mode!=='busted')return;
 if(state.rally)state=depart({...state.rally.save,debt:state.debt});
 else state=newRun({debt:state.debt,banked:state.banked,takedowns:state.takedowns,busts:state.busts,escapes:state.escapes,distance:state.distance});
 seed();mode='play';$('bustedOverlay').style.display='none';heatSaid=1;
}
$('bustedOverlay').addEventListener('click',continueRun);
function showStop(){
 const {target,result,save}=state.rally;
 const {missed,paid,fast}=result;
 mode='stop';
 $('hud').style.visibility='hidden';
 $('hud').inert=true;
 keys.clear();drag=0;pointer=null;slow=watch=0;
 $('stopTitle').textContent=missed?'Missed the exit':target.hideout;
 $('stopResult').textContent=missed?'Take '+target.name+' on the '+(target.side<0?'left.':'right.'):
  !save.leg?'You found the first hideout. Beat the clock for 500 extra acorns.':
  result.lap?'Island loop complete in '+(save.elapsed+state.time).toFixed(1)+'s · '+(save.fast+Number(fast))+'/5 on time · '+fmt(paid)+' paid off':
  (fast?'Beat the clock! ':'Safe inside. ')+state.time.toFixed(2)+'s / '+target.par+'s · '+fmt(paid)+' paid off';
 const next=destination(result.save);
 $('depart').textContent=(missed?'Retry':'Race to')+' '+next.hideout+' ›';
 $('stop').hidden=false;
 $('depart').focus({preventScroll:true});
}
function leaveStop(){
 if(mode!=='stop')return;
 state=depart(state.rally.result.save);
 $('stop').hidden=true;
 $('hud').style.visibility='';
 $('hud').inert=false;
 keys.clear();last=0;mode='play';curZone=zoneAt(state.distance).id;
 heatSaid=1;boxed=inTunnel=false;
 seed();
}
$('depart').onclick=leaveStop;

const SAY={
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
 hide:()=>['Hidden!','good'],
 hideFail:()=>['Too close to hide!','bad'],
 copter:()=>['REPO COPTER INBOUND','bad',1500],
 patrol:e=>e.o?.role==='search'?['CRUISER SWEEPING UP BEHIND','bad',1500]:['Patrol ahead — pass wide','bad',1500],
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
   radar.fillStyle='rgba(255,214,120,.42)';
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
  if(o.type==='pursuer'){col=o.wrecked?'#7d6e64':o.role==='patrol'||o.role==='search'||o.role==='parked'?'#ffb21f':o.flies?'#ff6ad0':'#ff4a3a';if(o.flies||o.kind!=='nephew')r*=1.35;}
  else if(o.type==='blockvan'||o.type==='spikes')col='#ff9a2a';
  else if(o.type==='traffic')col='rgba(255,255,255,.6)';
  else if(o.type==='camera'&&!o.done)col='#7fd0ff';
  else if(o.type==='cooldown'){col='#8cff6a';r*=1.3;}
  if(o.type==='breaker'&&!o.broken){       // a pursuit breaker worth steering for
   const bx=xAt(o.x,o.z),by=cy-o.z*kz,q=W*.045;
   radar.fillStyle='#ffd23a';radar.beginPath();radar.moveTo(bx,by-q);radar.lineTo(bx+q,by+q*.8);radar.lineTo(bx-q,by+q*.8);radar.fill();
  }
  if(!col)continue;
  radar.fillStyle=col;radar.beginPath();radar.arc(xAt(o.x,o.z),cy-o.z*kz,r,0,7);radar.fill();
 }
 radar.restore();
 radar.fillStyle='#fff6d9';radar.beginPath();radar.moveTo(cx,cy-7);radar.lineTo(cx+5,cy+6);radar.lineTo(cx-5,cy+6);radar.fill();
}

let flashT=0;
function loop(now){
 if(renderer.interrupted){last=0;requestAnimationFrame(loop);return;}
 const real=last?clamp((now-last)/1000,0,.12):0;last=now;
 if(opening.active){
  opening.update(loop.shown?real:0);
  // Pull away from the curb after the final shot. Skipping keeps the rolling start.
  if(!opening.active)state.speed=0;
 }
 slow=Math.max(0,slow-real);watch=Math.max(0,watch-real);
 const dt=real*(slow>0?.35:1);
 if(!opening.active&&mode==='play'&&!state.won){
  const events=[];
  const steps=Math.ceil(dt*60),inp=input();
  for(let i=0;i<steps;i++)events.push(...(state.rally?driveLeg:advance)(state,dt/steps,inp));
  while(state.next-state.distance<60){row(state,state.next-state.distance);state.next+=10;}
  maybeSpawnCooldown(state);
  for(const e of events){
   if(e.kind==='stop'){showStop();continue;}
   sound.event(e);
   radio(e.kind==='tactic'?e.name:e.kind==='spotted'?e.cause||'spotted':e.kind==='street'&&state.mode==='pursuit'?(e.followed?'followed':'missed'):e.kind);
   if(e.kind==='takedown')slow=Math.max(slow,.55);
   if(e.kind==='break'&&e.chased){slow=Math.max(slow,1.3);watch=2.3;}
   if(e.kind==='busted'){mode='busted';$('bustFine').textContent=fmt(e.fine);$('bustLost').textContent=fmt(e.lost);$('bustedOverlay').style.display='flex';flashT=1;}
   if(e.kind==='evaded')banner('LOST THEM','Cool down — stay out of sight','good');
   if(e.kind==='escaped')banner('ESCAPED!','+'+fmt(e.bounty)+' bounty paid off your debt','good');
   if(e.kind==='spotted')banner(e.cause==='speeding'?'CHASE ON!':'SPOTTED!',{speeding:'You flew past a parked repo cruiser',camera:'The speed camera called it in',
    rammed:'You hit a repo cruiser',crash:'A repo cruiser saw that crash',known:'They know that kart',found:'The repo crew is back on you'}[e.cause]||'The repo crew is on you','bad');
   if(e.kind==='won'){mode='won';$('winOverlay').style.display='flex';}
   if(e.kind==='won'&&state.rally?.result?.lap){
    const {save,result}=state.rally;
    $('winOverlay').querySelector('small').textContent='Island loop · '+(save.elapsed+state.time).toFixed(1)+'s · '+(save.fast+Number(result.fast))+'/5 on time';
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
 const tail=state.objects.filter(o=>o.type==='pursuer'&&!o.wrecked&&!o.oncoming&&!o.apart&&o.role!=='parked'&&o.z<0&&(!o.flies||!tunnelAt(state.distance+o.z))).sort((a,b)=>b.z-a.z)[0];
 if(!opening.active)$('gear').textContent=sound.frame(state,mode,slow>0,real,renderer.rain);
 const label=tail?(tail.flies?'Copter':tail.kind==='truck'?'Truck':tail.kind==='bruiser'?'Bruiser':'Cruiser')+' · '+Math.ceil(-tail.z)+' m':state.mode==='cooldown'?'Cooling down':state.mode==='patrol'?'Clear':'Out of sight';
 $('gap').textContent=label;
 $('gap').classList.toggle('close',!!tail&&-tail.z<tail.l+3);
 const heatPct=Math.min(1,state.heat/5),lvl=Math.min(5,Math.floor(state.heat));
 $('heatFill').setAttribute('y',String(70-heatPct*70));
 $('heatName').textContent=state.mode==='patrol'?(state.heat<1.6?'Cruising':'Laying low'):state.mode==='cooldown'?'Cooldown':HEAT_NAMES[lvl];
 $('heatStars').innerHTML='<b>'+'★'.repeat(lvl)+'</b>'+'★'.repeat(5-lvl);
 $('heatBox').className='chip'+(heatPct>.6&&state.mode==='pursuit'?' hot':'');
 $('debtAmount').textContent=fmt(state.debt);
 $('leg').hidden=!state.rally||mode!=='play';
 if(state.rally&&mode==='play'){
  const {target,save}=state.rally;
  $('legName').textContent=(save.leg?((save.leg-1)%5+1)+'/5 · ':'')+target.hideout;
  $('legTurn').textContent=routeHint(state);
  $('legClock').textContent=save.leg?state.time.toFixed(1)+' / '+target.par+'s':'Find shelter';
  $('leg').classList.toggle('near',target.turn-state.distance<95);
 }
 $('bountyAmount').textContent=fmt(state.bounty);
 $('bountyRow').classList.toggle('live',state.bounty>0);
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
  else renderer.render(state,mode==='stop'?0:dt,mode,looking,watch>0,0,view);
 }catch(error){
  // A driver can reset mid-compile before the contextlost event is dispatched.
  if(!renderer.interrupted)throw error;
 }
 if(renderer.interrupted){last=0;requestAnimationFrame(loop);return;}
 if(!loop.shown){loop.shown=true;window.__rrReady?.();}
 requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
window.__repoRally={get state(){return state},get mode(){return opening.active?'arrival':mode},get audio(){return sound.debug},keys,continueRun,radio};
