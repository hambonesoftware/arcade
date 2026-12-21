import {newRun,advance,row,maybeSpawnCooldown,zoneAt,HEAT_NAMES,clamp} from './core.js';
import {installSound} from './sound.js';
import {makeRenderer} from './render.js';
const $=id=>document.getElementById(id);
const canvas=$('world');
const renderer=makeRenderer(canvas);
const sound=installSound($('sound'));
let state=newRun(),last=0,mode='play',keys=new Set(),pointer=null,drag=0,curZone=zoneAt(0).id;
function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;renderer.resize(w,h);}
window.addEventListener('resize',resize);resize();
function seed(){for(let z=10;z<70;z+=9)row(state,z);state.next=72;}
seed();
document.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','a','d','A','D'].includes(e.key))keys.add(e.key.toLowerCase());});
document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown',e=>{pointer=e.pointerId;canvas.setPointerCapture(pointer);drag=clamp((e.clientX-canvas.clientWidth/2)/(canvas.clientWidth*.3),-1,1);});
canvas.addEventListener('pointermove',e=>{if(pointer===e.pointerId)drag=clamp((e.clientX-canvas.clientWidth/2)/(canvas.clientWidth*.3),-1,1);});
for(const ev of ['pointerup','pointercancel'])canvas.addEventListener(ev,e=>{if(pointer===e.pointerId){pointer=null;drag=0;}});
let mirrorPointer=null;
const mirror=$('mirror');
mirror.addEventListener('pointerdown',e=>{
 mirror.setPointerCapture(e.pointerId);mirrorPointer=e.pointerId;
});
for(const ev of ['pointerup','lostpointercapture','pointercancel'])mirror.addEventListener(ev,e=>{
 if(e.pointerId===mirrorPointer)mirrorPointer=null;
});
document.addEventListener('keydown',e=>{if(e.code==='Space'&&e.target!==$('sound')){e.preventDefault();keys.add(' ');}});
window.addEventListener('blur',()=>{keys.clear();drag=0;pointer=mirrorPointer=null;last=0;});
function steer(){return clamp((keys.has('arrowright')||keys.has('d')?1:0)-(keys.has('arrowleft')||keys.has('a')?1:0)+drag,-1,1);}
function toast(text,cls){const el=$('toast');el.textContent=text;el.className=cls||'';el.style.opacity=1;clearTimeout(toast.t);toast.t=setTimeout(()=>el.style.opacity=0,900);}
let flashT=0;
function loop(now){
 const dt=last?clamp((now-last)/1000,0,.12):0;last=now;
 if(mode==='play'&&!state.won){
  const events=[];
  const steps=Math.ceil(dt*60);
  for(let i=0;i<steps;i++)events.push(...advance(state,dt/steps,steer()));
  while(state.next-state.distance<60){row(state,state.next-state.distance);state.next+=10;}
  maybeSpawnCooldown(state);
  for(const e of events){
   if(e.kind==='caught'){toast('CAUGHT! +'+e.loss+' debt','bad');flashT=1;}
   if(e.kind==='coin')toast('+'+e.o.value+' paid off!','good');
   if(e.kind==='escape')toast('Crew evaded!','good');
   if(e.kind==='break')toast('SMASH BOOST!','good');
   if(e.kind==='won'){mode='won';$('winOverlay').style.display='flex';}
  }
  const zone=zoneAt(state.distance);
  if(zone.id!==curZone){curZone=zone.id;toast(zone.name,'');}
 }
 flashT=Math.max(0,flashT-dt*2);
 $('flash').style.opacity=flashT*.35;
 const tail=state.objects.filter(o=>o.type==='pursuer'&&!o.caught).sort((a,b)=>b.z-a.z)[0];
 sound(state,tail);
 const label=tail?(tail.flies?'Copter':tail.kind==='truck'?'Truck':'Van')+' · '+Math.ceil(-tail.z)+' m':state.escape>0?'Evading':'Clear';
 $('gap').textContent=label;
 $('gap').classList.toggle('close',!!tail&&-tail.z<tail.contact+2);
 const heatPct=Math.min(1,state.heat/5),lvl=Math.min(5,Math.floor(state.heat));
 $('heatFill').setAttribute('y',String(70-heatPct*70));
 $('heatName').textContent=tail&&lvl===0?'Pursuit':HEAT_NAMES[lvl];
 $('heatStars').innerHTML='<b>'+'★'.repeat(lvl)+'</b>'+'★'.repeat(5-lvl);
 $('heatBox').className='chip'+(heatPct>.6?' hot':'');
 $('debtAmount').textContent=Math.max(0,Math.ceil(state.debt)).toLocaleString();
 const kmh=Math.round(state.speed*3.6),sp=clamp(kmh/180,0,1);
 $('speed').textContent=kmh;
 $('gaugeArc').setAttribute('stroke-dasharray',(sp*100).toFixed(1)+' 100');
 $('needle').setAttribute('transform','rotate('+(-120+sp*240).toFixed(1)+' 85 85)');
 const looking=mode==='play'&&(mirrorPointer!==null||keys.has(' '));
 document.body.classList.toggle('looking',looking);
 renderer.render(state,dt,mode,looking);
 if(!loop.shown){loop.shown=true;window.__rrReady?.();}
 requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
window.__repoRally={state,get mode(){return mode}};
