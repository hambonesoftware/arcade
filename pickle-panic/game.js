import {clamp,newRun,advance,row,addScore} from './core.js';
const $=id=>document.getElementById(id),canvas=$('world'),ctx=canvas.getContext('2d');
let W=0,H=0,DPR=1,state=newRun(),mode='menu',last=0,particles=[],flash=0,shake=0,toastTime=0,cam=1,clock=0;
let keys=new Set(),pointer=null,drag=0,buttonDir=0,buttonPointer=null,saved=false;
const key='hambone-pickle-panic-scores-v1';
let board=[];
try{const data=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(data))board=data.filter(x=>/^[A-Z]{3}$/.test(x.name)&&Number.isFinite(x.score)).sort((a,b)=>b.score-a.score).slice(0,10);}catch{}
function boardView(id){
 const el=$(id);el.replaceChildren();const h=document.createElement('h3');h.textContent='HIGH SCORES · TOP 10';el.append(h);
 const rows=board.length?board.slice(0,mode==='over'?10:5):[{name:'---',score:0}];
 rows.forEach((o,i)=>{const d=document.createElement('div');d.className='rank';for(const [j,v] of [String(i+1).padStart(2,'0'),o.name,Math.floor(o.score).toLocaleString()].entries()){const n=document.createElement(j===1?'strong':'span');n.textContent=v;d.append(n);}el.append(d);});
}
function resize(){W=canvas.clientWidth;H=canvas.clientHeight;DPR=Math.min(2,devicePixelRatio||1);canvas.width=Math.round(W*DPR);canvas.height=Math.round(H*DPR);ctx.setTransform(DPR,0,0,DPR,0,0);}
window.addEventListener('resize',resize);resize();
function seedHill(){state.objects=[];for(let z=7;z<110;z+=8.8)state.objects.push(...row(state,z));state.next=110;}
seedHill();boardView('menuBoard');
function setMode(m){mode=m;for(const [id,name] of [['menu','menu'],['paused','paused'],['over','over']])$(id).hidden=m!==name;$('controls').hidden=m!=='play';$('pause').hidden=m!=='play';keys.clear();buttonDir=0;buttonPointer=null;pointer=null;drag=0;$('left').classList.remove('active');$('right').classList.remove('active');}
function start(){state=newRun();seedHill();particles=[];flash=shake=toastTime=0;cam=1;saved=false;$('toast').textContent='';setMode('play');updateHUD();}
function end(){setMode('over');$('finalScore').textContent=state.score.toLocaleString();$('summary').textContent=Math.floor(state.distance)+' m rolled · '+state.broken+' things smashed · '+state.peak.toFixed(1)+' m biggest';$('initials').value='';$('entry').hidden=state.score===0||(board.length>=10&&state.score<board[9].score);$('saved').hidden=true;boardView('endBoard');}
$('start').onclick=$('retry').onclick=start;
$('pause').onclick=()=>setMode('paused');$('resume').onclick=()=>setMode('play');
$('quit').onclick=$('home').onclick=()=>{setMode('menu');boardView('menuBoard');};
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
function updateHUD(){$('score').textContent=state.score.toLocaleString();$('distance').textContent=Math.floor(state.distance)+' m';$('health').textContent=state.health+'%';$('size').textContent=state.size.toFixed(1)+' m';$('combo').textContent=state.combo>1?'×'+state.combo+' combo':'Keep rolling';$('fill').style.width=state.health+'%';$('fill').style.background=state.health>55?'#bbf36c':state.health>25?'#ffd16f':'#ff7965';$('zone').textContent=zone();}
const rnd=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
function projection(x,z,y=0){const d=Math.max(6,z+18),p=18/d,base=Math.min(W/23,H/12)*cam;return {x:W/2+(x-state.x*.22)*base*p,y:H*.25+H*.49*p-y*base*p,s:base*p};}
function polygon(points,color){ctx.fillStyle=color;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();}
function ellipse(x,y,rx,ry,color){ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),0,0,Math.PI*2);ctx.fill();}
function round(x,y,w,h,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));ctx.fill();}
function hill(){
 const sky=ctx.createLinearGradient(0,0,0,H*.5);sky.addColorStop(0,'#8ed4dd');sky.addColorStop(1,'#f7e6ad');ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
 ellipse(W*.78,H*.11,H*.052,H*.052,'#fff2b1');
 for(let k=0;k<3;k++){ctx.fillStyle=['#8db6a1','#82aa78','#719b65'][k];ctx.beginPath();ctx.moveTo(0,H*.38);for(let x=0;x<=W+12;x+=12)ctx.lineTo(x,H*(.23+k*.035)+Math.sin(x/W*8+k*1.9-state.x*.04)*H*.035+Math.cos(x/W*15+k)*H*.015);ctx.lineTo(W,H*.42);ctx.lineTo(0,H*.42);ctx.fill();}
 ctx.fillStyle='#7ca348';ctx.fillRect(0,H*.25,W,H*.75);
 const step=5,offset=state.distance%step;
 for(let n=25;n>=-4;n--){const z=n*step-offset,z2=z+step;if(z2<-8)continue;
  const a=projection(-13,z),b=projection(13,z),c=projection(13,z2),d=projection(-13,z2);
  const idx=Math.floor(state.distance/step)+n;
  polygon([[0,a.y],[W,a.y],[W,c.y],[0,c.y]],idx%2?'#8bb74f':'#86af4b');
  polygon([[a.x,a.y],[b.x,b.y],[c.x,c.y],[d.x,d.y]],idx%2?'#a8c968':'#a1c360');
  for(const side of [-1,1]){const q=projection(side*11.8,z),t=projection(side*12.2,z),u=projection(side*12.2,z2),v=projection(side*11.8,z2);polygon([[q.x,q.y],[t.x,t.y],[u.x,u.y],[v.x,v.y]],'#d7d690');}
  for(let j=0;j<3;j++){const x=(rnd(idx*9+j)*2-1)*11,z0=z+rnd(idx*12+j)*step;const q=projection(x,z0);if(q.y>H*.28&&q.y<H){ctx.strokeStyle='#6e994b88';ctx.lineWidth=Math.max(.5,q.s*.04);ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(q.x-q.s*.1,q.y-q.s*.16);ctx.moveTo(q.x,q.y);ctx.lineTo(q.x+q.s*.12,q.y-q.s*.2);ctx.stroke();}}
 }
}
function box(w,h,color){polygon([[-w/2,0],[w/2,0],[w/2,-h],[-w/2,-h]],color);polygon([[w/2,0],[w*.67,-h*.14],[w*.67,-h*1.14],[w/2,-h]],'#00000032');polygon([[-w/2,-h],[w/2,-h],[w*.67,-h*1.14],[-w*.33,-h*1.14]],'#ffffff35');}
function obj(o){if(o.hit&&o.destroyed)return;const q=projection(o.x,o.z);if(q.y>H+100||q.y<H*.25||q.x<-W*.5||q.x>W*1.5)return;const s=q.s*o.r;ctx.save();ctx.translate(q.x,q.y);ctx.scale(s,s);ellipse(.13,.04,1.03,.26,'#324a2450');
 switch(o.kind){
 case 'pot': polygon([[-.7,-1],[.7,-1],[.46,0],[-.46,0]],o.color);round(-.8,-1.12,1.6,.24,.07,'#b7512b');for(let i=0;i<5;i++){ctx.save();ctx.rotate((i-2)*.27);ellipse(0,-1.5,.22,.58,i%2?'#559c45':'#79b94e');ctx.restore();}break;
 case 'crate':box(1.7,1.45,o.color);ctx.strokeStyle='#705033';ctx.lineWidth=.1;ctx.strokeRect(-.7,-1.29,1.4,1.12);ctx.beginPath();ctx.moveTo(-.7,-.17);ctx.lineTo(.7,-1.29);ctx.stroke();break;
 case 'fence':for(let i=-2;i<=2;i++){const x=i*.36;polygon([[x-.13,0],[x+.13,0],[x+.13,-1.4],[x,-1.62],[x-.13,-1.4]],o.color);}round(-1,-1.12,2,.13,.02,'#b99b73');round(-1,-.45,2,.13,.02,'#b99b73');break;
 case 'bin':round(-.68,-1.55,1.36,1.55,.14,o.color);round(-.78,-1.65,1.56,.25,.08,'#435d5c');round(-.24,-1.76,.48,.15,.07,'#435d5c');for(let i=-1;i<=1;i++)round(i*.33-.03,-1.3,.06,1.12,.03,'#a7b9ac');break;
 case 'rock':polygon([[-1,-.16],[-.76,-1.02],[-.18,-1.45],[.65,-1.14],[1,-.35],[.6,0],[-.6,0]],o.color);polygon([[-.76,-1.02],[-.18,-1.45],[.65,-1.14],[.18,-.6],[-.5,-.65]],'#b2beb3');polygon([[.18,-.6],[.65,-1.14],[1,-.35],[.6,0]],'#64776e');break;
 case 'tree':round(-.19,-1.8,.38,1.8,.07,'#885e3e');ellipse(0,-1.85,.88,1.02,'#3c753d');ellipse(-.37,-2.13,.65,.76,'#6ea64c');ellipse(.42,-2.18,.65,.76,'#589848');ellipse(-.05,-2.68,.66,.69,'#7eb34e');break;
 case 'car':round(-1.1,-.65,2.2,.65,.18,o.color);round(-.64,-1.18,1.35,.72,.24,o.color);round(-.51,-1.06,1.08,.37,.08,'#b8dbe1');round(-.03,-1.06,.08,.37,.02,'#384e56');for(const x of [-.73,.73]){ellipse(x,0,.25,.29,'#313d39');ellipse(x,0,.12,.13,'#c6c8ae');}round(-1,-.46,.25,.14,.05,'#fff0b3');round(.75,-.46,.25,.14,.05,'#fff0b3');break;
 case 'shed':box(1.8,1.44,o.color);polygon([[-1.04,-1.39],[0,-2.15],[1.04,-1.39]],'#733b35');polygon([[0,-2.15],[.38,-2.29],[1.35,-1.53],[1.04,-1.39]],'#98554a');round(-.31,-.87,.62,.87,.02,'#6f493c');round(.43,-1.13,.3,.35,.02,'#b9d9c1');break;
 case 'tower':box(1.38,2.2,o.color);for(let i=0;i<3;i++)box(.15,.22,'#b3bcb7');polygon([[-.8,-2.2],[0,-2.9],[.8,-2.2]],'#596c6e');round(-.19,-1.7,.38,.48,.05,'#42575a');round(-.21,-.68,.42,.68,.06,'#455b5a');break;
 }
 if(!o.hit){const good=state.size>=o.need;ellipse(0,.12,.12,.12,good?'#ddff8e':'#ff9376');if(o.z<25&&s>9){ctx.font='900 '+Math.max(.35,10/s)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='bottom';ctx.fillStyle=good?'#eeffd1':'#fff0b8';ctx.strokeStyle='#233d2d';ctx.lineWidth=.075;ctx.strokeText(o.need.toFixed(1)+'m',0,.68);ctx.fillText(o.need.toFixed(1)+'m',0,.68);}}
 ctx.restore();
}
function pickle(){const p=projection(state.x,0),s=p.s*Math.max(.75,state.size),cx=p.x,cy=p.y-state.jump*p.s;
 ellipse(cx,p.y,s*1.5,s*.38,'#23412165');
 ctx.save();ctx.translate(cx,cy-s*.66);ctx.rotate(clamp(state.vx*.035,-.18,.18));
 const rx=s*1.44,ry=s*.66;ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,Math.PI*2);ctx.save();ctx.clip();
 const g=ctx.createLinearGradient(0,-ry,0,ry);g.addColorStop(0,'#d0ed70');g.addColorStop(.27,'#9dca43');g.addColorStop(.65,'#5e9b38');g.addColorStop(1,'#2a6436');ctx.fillStyle=g;ctx.fillRect(-rx,-ry,rx*2,ry*2);
 for(let i=0;i<9;i++){const a=state.angle+i*Math.PI*2/9;if(Math.cos(a)<0)continue;const y=Math.sin(a)*ry;ctx.strokeStyle=i%2?'#396e3455':'#d0ea6355';ctx.lineWidth=ry*.11;ctx.beginPath();ctx.moveTo(-rx*.94,y*.5);ctx.quadraticCurveTo(0,y*1.16,rx*.94,y*.55);ctx.stroke();}
 for(let i=0;i<42;i++){const x=(rnd(i*13+1)*2-1)*rx*.91,phase=state.angle+rnd(i*23+2)*Math.PI*2;if(Math.cos(phase)<0)continue;const y=Math.sin(phase)*ry*.88*Math.sqrt(1-(x/rx)**2);const bump=ry*(.075+rnd(i+71)*.05);ellipse(x,y,bump*1.25,bump,'#3f793c');ellipse(x-bump*.22,y-bump*.28,bump*.54,bump*.43,'#bbd959');}
 if(state.health<90){ctx.strokeStyle='#294f2c';ctx.lineWidth=Math.max(1,s*.045);for(let i=0;i<Math.ceil((100-state.health)/16);i++){const x=(rnd(i+92)*2-1)*rx*.8,y=(rnd(i+172)*2-1)*ry*.7;ctx.beginPath();ctx.moveTo(x,y-ry*.25);ctx.lineTo(x+rx*.12,y);ctx.lineTo(x-rx*.05,y+ry*.22);ctx.lineTo(x+rx*.12,y+ry*.45);ctx.stroke();}}
 ctx.restore();ctx.strokeStyle='#315f36';ctx.lineWidth=Math.max(1,s*.05);ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,Math.PI*2);ctx.stroke();ctx.restore();
}
function burst(o,hit){const q=projection(o.x,o.z,o.r*.5);for(let i=0;i<(hit?22:15);i++)particles.push({x:q.x,y:q.y,vx:(Math.random()-.5)*240,vy:-50-Math.random()*220,life:.55+Math.random()*.35,t:0,color:hit?(i%2?'#b1dc55':'#4c823b'):o.color,size:3+Math.random()*Math.min(12,q.s*.4)});}
function draw(dt){ctx.save();if(shake>0)ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);hill();
 const sorted=state.objects.slice().sort((a,b)=>b.z-a.z);
 for(const o of sorted)if(o.z>=0)obj(o);pickle();for(const o of sorted)if(o.z<0)obj(o);
 for(const p of particles){ctx.globalAlpha=Math.max(0,1-p.t/p.life);ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.t*6);ctx.fillStyle=p.color;ctx.fillRect(-p.size/2,-p.size/2,p.size,p.size*.75);ctx.restore();}
 ctx.globalAlpha=1;ctx.restore();if(flash>0){ctx.fillStyle='rgba(255,113,76,'+flash*.34+')';ctx.fillRect(0,0,W,H);}
 if(mode==='play'){for(const p of particles){p.t+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=390*dt;}particles=particles.filter(p=>p.t<p.life);flash=Math.max(0,flash-dt*2);shake=Math.max(0,shake-dt*45);}
}
function loop(now){const dt=Math.min(.045,(now-last)/1000||0);last=now;clock+=dt;
 if(mode==='play'){
  const events=advance(state,dt,steer());
  while(state.next-state.distance<105){state.objects.push(...row(state,state.next-state.distance));state.next+=Math.max(8,12-state.distance*.001);}
  for(const e of events){const hit=e.kind==='hit';e.o.destroyed=!hit;burst(e.o,hit);toastTime=.95;$('toast').textContent=hit?'OUCH! −'+e.damage+'%':'+'+e.gain+' · '+e.o.name;$('toast').style.color=hit?'#ffbc9e':'#f0ff9d';if(hit){flash=.85;shake=12;}else shake=Math.min(6,2+state.size*.3);}
  if(toastTime>0){toastTime-=dt;if(toastTime<=0)$('toast').textContent='';}
  cam+=(1/(1+Math.max(0,state.size-1)*.09)-cam)*Math.min(1,dt*3);updateHUD();if(state.dead)end();
 }else if(mode==='menu'){state.angle+=dt*1.4;}
 draw(dt);requestAnimationFrame(loop);
}
setMode('menu');requestAnimationFrame(loop);