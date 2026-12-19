import {clamp,newRun,advance,row,addScore} from './core.js';
import {makeRenderer} from './renderer.js';
const $=id=>document.getElementById(id),canvas=$('world');
let ctx,renderer,breakTime=0;
canvas.addEventListener('webglcontextlost',e=>{
 e.preventDefault();
 if(mode==='play')setMode('paused');
 $('resume').textContent='Waiting for graphics...';
 $('resume').disabled=true;
});
canvas.addEventListener('webglcontextrestored',()=>{
 $('resume').textContent='Keep rolling';
 $('resume').disabled=false;
});
function classic(){
ctx=canvas.getContext('2d');
function loadSprite(file){const img=new Image();img.decoding='async';img.src='./assets/sprites/'+file;return img;}
const heroSprites=Object.fromEntries([100,75,50,25,0].map(t=>[t,loadSprite('hero-pickle-'+t+'.png')]));
const propSprites={crate:loadSprite('wooden_crate_01.png'),bin:loadSprite('metal_trash_can.png'),rock:loadSprite('boulder_01.png'),pot:loadSprite('planter_pot_clay.png')};
return makeRenderer(canvas,heroSprites,propSprites);
}
const params=new URLSearchParams(location.search);
const quality=$('quality');
quality.value=params.get('quality')||'auto';
quality.onchange=()=>{params.set('quality',quality.value);location.search=params;};
async function boot(){
 if(quality.value==='classic'||!canvas.getContext('webgl2',{antialias:quality.value==='high',alpha:false,powerPreference:'high-performance'})){
  renderer=classic();
  resize();renderer.render(state,0,mode);
 }else{
  try{
   const {downhill}=await import('./downhill.js');
   renderer=await downhill(canvas,quality.value,(n,total)=>$('start').textContent='LOADING HILL '+Math.floor(n/total*100)+'%');
   resize();renderer.render(state,0,mode);
  }catch(error){
   console.error(error);
   $('start').textContent='3D unavailable · Play classic';
   $('start').disabled=false;
   $('start').onclick=()=>{quality.value='classic';quality.onchange();};
   return;
  }
 }
 canvas.dataset.renderer=ctx?'classic':'webgl2';
 $('start').disabled=false;
 $('start').textContent="LET'S ROLL!";
 requestAnimationFrame(loop);
}
let W=0,H=0,DPR=1,state=newRun(),mode='menu',last=0,toastTime=0,hitStop=0,lastZone='',lastScore=-1,lastHealth=-1;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let keys=new Set(),pointer=null,drag=0,buttonDir=0,buttonPointer=null,saved=false;
const key='hambone-pickle-panic-scores-v1';
let board=[];
try{const data=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(data))board=data.filter(x=>/^[A-Z]{3}$/.test(x.name)&&Number.isFinite(x.score)).sort((a,b)=>b.score-a.score).slice(0,10);}catch{}
function boardView(id){
 const el=$(id);el.replaceChildren();const h=document.createElement('h3');h.textContent='HIGH SCORES · TOP 10';el.append(h);
 const rows=board.length?board.slice(0,mode==='over'?10:5):[{name:'---',score:0}];
 rows.forEach((o,i)=>{const d=document.createElement('div');d.className='rank';for(const [j,v] of [String(i+1).padStart(2,'0'),o.name,Math.floor(o.score).toLocaleString()].entries()){const n=document.createElement(j===1?'strong':'span');n.textContent=v;d.append(n);}el.append(d);});
}
function resize(){if(!renderer)return;W=canvas.clientWidth;H=canvas.clientHeight;if(ctx){DPR=Math.min(2,devicePixelRatio||1);canvas.width=Math.round(W*DPR);canvas.height=Math.round(H*DPR);ctx.setTransform(DPR,0,0,DPR,0,0);}renderer.resize(W,H);}
window.addEventListener('resize',resize);resize();
function seedHill(){state.objects=[];for(let z=7;z<48;z+=8.8)state.objects.push(...row(state,z));state.next=51;}
seedHill();boardView('menuBoard');
function setMode(m){mode=m;$('toast').hidden=m!=='play';$('hud').hidden=m==='menu'||m==='over';for(const [id,name] of [['menu','menu'],['paused','paused'],['over','over']])$(id).hidden=m!==name;$('controls').hidden=m!=='play';$('pause').hidden=m!=='play';$('speed').hidden=m!=='play';$('zone').hidden=m!=='play';keys.clear();buttonDir=0;buttonPointer=null;pointer=null;drag=0;$('left').classList.remove('active');$('right').classList.remove('active');}
function start(){state=newRun();seedHill();renderer.reset();toastTime=hitStop=0;lastScore=lastHealth=-1;lastZone='';saved=false;$('toast').textContent='';setMode('play');updateHUD();}
function end(){setMode('over');$('finalScore').textContent=state.score.toLocaleString();$('summary').textContent=Math.floor(state.distance)+' m rolled · '+state.broken+' things smashed · '+state.peak.toFixed(1)+' m biggest';$('initials').value='';$('entry').hidden=state.score===0||(board.length>=10&&state.score<board[9].score);$('saved').hidden=true;boardView('endBoard');}
$('start').onclick=$('retry').onclick=start;
$('pause').onclick=()=>setMode('paused');$('resume').onclick=()=>setMode('play');
$('quit').onclick=$('home').onclick=()=>{state=newRun();seedHill();renderer.reset();setMode('menu');boardView('menuBoard');};
$('initials').addEventListener('input',e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z]/g,'').slice(0,3);});
$('entry').addEventListener('submit',e=>{e.preventDefault();if(saved)return;const next=addScore(board,$('initials').value,state.score,state.distance);if(!next)return;board=next;saved=true;try{localStorage.setItem(key,JSON.stringify(board));$('saved').textContent='Score saved!';}catch{$('saved').textContent='Score saved for this session (storage unavailable).';}$('entry').hidden=true;$('saved').hidden=false;boardView('endBoard');});
document.addEventListener('keydown',e=>{if(e.target.tagName==='INPUT')return;if(['ArrowLeft','ArrowRight','a','d','A','D','Escape',' '].includes(e.key)){e.preventDefault();if(e.key==='Escape'||e.key===' '){if(!e.repeat&&mode==='play')setMode('paused');else if(!e.repeat&&mode==='paused')setMode('play');}else keys.add(e.key.toLowerCase());}});
document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
function clearInput(){keys.clear();buttonDir=0;buttonPointer=null;pointer=null;drag=0;$('left').classList.remove('active');$('right').classList.remove('active');}
window.addEventListener('blur',()=>{clearInput();if(mode==='play')setMode('paused');});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='play')setMode('paused');});
for(const [id,dir] of [['left',-1],['right',1]]){
 const el=$(id);el.addEventListener('pointerdown',e=>{if(mode!=='play')return;e.preventDefault();el.setPointerCapture(e.pointerId);buttonPointer=e.pointerId;buttonDir=dir;$('left').classList.toggle('active',dir<0);$('right').classList.toggle('active',dir>0);});
 const stop=e=>{if(buttonPointer===e.pointerId){buttonDir=0;buttonPointer=null;$('left').classList.remove('active');$('right').classList.remove('active');}};
 for(const t of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(t,stop);
}
canvas.addEventListener('pointerdown',e=>{if(mode!=='play')return;pointer=e.pointerId;canvas.setPointerCapture(pointer);drag=clamp((e.clientX-W/2)/(W*.29),-1,1);});
canvas.addEventListener('pointermove',e=>{if(pointer===e.pointerId)drag=clamp((e.clientX-W/2)/(W*.29),-1,1);});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{if(pointer===e.pointerId){pointer=null;drag=0;}});
function steer(){return clamp(buttonDir+drag+(keys.has('arrowright')||keys.has('d')?1:0)-(keys.has('arrowleft')||keys.has('a')?1:0),-1,1);}
function zone(){return state.distance<160?'THE GARDEN':state.distance<380?'SUBURBAN CHAOS':state.distance<680?'FARM COUNTRY':'DILL VALLEY';}
function pop(el,cls){el.classList.remove(cls);void el.offsetWidth;el.classList.add(cls);}
function updateHUD(){
 if(state.score!==lastScore){$('score').textContent=state.score.toLocaleString();if(lastScore>=0&&!reduced)pop($('score'),'score-pop');lastScore=state.score;}
 $('distance').textContent=Math.floor(state.distance)+' m';
 if(state.health!==lastHealth){$('health').textContent=state.health+'%';$('fill').style.width=state.health+'%';$('fill').style.background=state.health>55?'linear-gradient(90deg,#78b343,#d7ff87)':state.health>25?'linear-gradient(90deg,#c78b3b,#ffd16f)':'linear-gradient(90deg,#a43f39,#ff9476)';if(lastHealth>=0&&!reduced)pop($('health'),'damage-pop');lastHealth=state.health;}
 $('size').textContent=state.size.toFixed(1)+' m';$('combo').textContent=state.combo>1?'×'+state.combo+' combo':'Keep rolling';
 const z=zone();if(z!==lastZone){$('zone').textContent=z;if(!reduced)pop($('zone'),'zone-pop');lastZone=z;}
 $('speed').textContent=Math.round(state.speed*3.6)+' km/h';
}
function loop(now){const dt=Math.min(.045,(now-last)/1000||0);last=now;
 if(mode==='play'){
  hitStop=Math.max(0,hitStop-dt);const events=(hitStop>0?[]:advance(state,dt,steer()));
  while(state.next-state.distance<48){state.objects.push(...row(state,state.next-state.distance));state.next+=Math.max(8,12-state.distance*.001);}
  for(const e of events){const hit=e.kind==='hit';e.o.destroyed=!hit;renderer.impact(e.o,hit,state);hitStop=reduced?0:Math.max(hitStop,hit?.045:Math.min(.075,e.o.r*.018));toastTime=.95;$('toast').textContent=hit?'OUCH! −'+e.damage+'%':'+'+e.gain+' · '+e.o.name;$('toast').style.color=hit?'#ffbc9e':'#f0ff9d';if(!reduced)pop($('toast'),'impact-pop');}
  if(toastTime>0){toastTime-=dt;if(toastTime<=0)$('toast').textContent='';}
  updateHUD();if(state.dead){setMode('breaking');breakTime=.72;}
 }else if(mode==='breaking'){breakTime-=dt;if(breakTime<=0)end();}
 else if(mode==='menu'){state.angle+=dt*1.4;}
 renderer.render(state,dt,mode);requestAnimationFrame(loop);
}
setMode('menu');boot();