import {newRun,advance,row,maybeSpawnCooldown,zoneAt,HEAT_NAMES,clamp} from './core.js';
import {makeRenderer} from './render.js';
const $=id=>document.getElementById(id);
const canvas=$('world');
const renderer=makeRenderer(canvas);
let state=newRun(),last=0,mode='play',keys=new Set(),pointer=null,drag=0,curZone=zoneAt(0).id;
function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;renderer.resize(w,h);}
window.addEventListener('resize',resize);resize();
function seed(){state.objects=[];for(let z=10;z<70;z+=9)row(state,z);state.next=72;}
seed();
document.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','a','d','A','D'].includes(e.key))keys.add(e.key.toLowerCase());});
document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown',e=>{pointer=e.pointerId;canvas.setPointerCapture(pointer);drag=clamp((e.clientX-canvas.clientWidth/2)/(canvas.clientWidth*.3),-1,1);});
canvas.addEventListener('pointermove',e=>{if(pointer===e.pointerId)drag=clamp((e.clientX-canvas.clientWidth/2)/(canvas.clientWidth*.3),-1,1);});
for(const ev of ['pointerup','pointercancel'])canvas.addEventListener(ev,e=>{if(pointer===e.pointerId){pointer=null;drag=0;}});
function steer(){return clamp((keys.has('arrowright')||keys.has('d')?1:0)-(keys.has('arrowleft')||keys.has('a')?1:0)+drag,-1,1);}
function toast(text,cls){const el=$('toast');el.textContent=text;el.className=cls||'';el.style.opacity=1;clearTimeout(toast.t);toast.t=setTimeout(()=>el.style.opacity=0,900);}
let flashT=0;
function loop(now){
 const dt=Math.min(.045,(now-last)/1000||0);last=now;
 if(mode==='play'&&!state.won){
  const events=advance(state,dt,steer());
  while(state.next-state.distance<60){row(state,state.next-state.distance);state.next+=10;}
  maybeSpawnCooldown(state);
  for(const e of events){
   if(e.kind==='caught'){toast('CAUGHT! +'+e.loss+' debt','bad');flashT=1;}
   if(e.kind==='coin')toast('+'+e.o.value+' paid off!','good');
   if(e.kind==='break')toast('SMASH!','good');
   if(e.kind==='won'){mode='won';$('winOverlay').style.display='flex';}
  }
  const zone=zoneAt(state.distance);
  if(zone.id!==curZone){curZone=zone.id;toast(zone.name,'');}
 }
 flashT=Math.max(0,flashT-dt*2);
 $('flash').style.opacity=flashT*.35;
 const heatPct=Math.min(1,state.heat/5),lvl=Math.min(5,Math.floor(state.heat));
 $('heatFill').setAttribute('y',String(70-heatPct*70));
 $('heatName').textContent=HEAT_NAMES[lvl];
 $('heatStars').innerHTML='<b>'+'★'.repeat(lvl)+'</b>'+'★'.repeat(5-lvl);
 $('heatBox').className='chip'+(heatPct>.6?' hot':'');
 $('debtAmount').textContent=Math.max(0,Math.ceil(state.debt)).toLocaleString();
 const kmh=Math.round(state.speed*7.5),sp=clamp((kmh-60)/100,0,1);
 $('speed').textContent=kmh;
 $('gaugeArc').setAttribute('stroke-dasharray',(sp*100).toFixed(1)+' 100');
 $('needle').setAttribute('transform','rotate('+(-120+sp*240).toFixed(1)+' 85 85)');
 renderer.render(state,dt,mode);
 if(!loop.shown){loop.shown=true;window.__rrReady?.();}
 requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
window.__repoRally={state,get mode(){return mode}};
