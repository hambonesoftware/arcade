import {road} from './core.js';
import {hash,mix,clamp,THEMES,themeIndex,rgba,shade,ellipse,poly,line,rr,grad,spriteFactory} from './art.js';
const TAU=Math.PI*2;
const mats={gnome:['#b8302a','#e9e0d0','shard'],melon:['#d8404a','#4f8a3c','juice'],plant:['#5c9448','#b75b39','leaf'],barrel:['#8f5f38','#c79a66','wood'],hay:['#d8b25c','#f0d68e','wood'],outhouse:['#9a7350','#c9a378','wood'],tractor:['#c9503c','#3b3f3c','metal'],van:['#f4b8c4','#fff1da','metal'],silo:['#b9c0bb','#8c9691','metal'],house:['#e7bc81','#a45e4c','stone'],windmill:['#d1c39e','#9f7950','wood'],pot:['#b75b39','#ed9866','shard'],crate:['#a66f3f','#e2bb7e','wood'],fence:['#d6c5a2','#fff2d4','wood'],bin:['#557575','#c1d3cf','metal'],rock:['#697c70','#d0d0b8','stone'],tree:['#53883c','#a7cd6c','leaf'],car:['#d45c48','#f4cf9c','metal'],shed:['#a96b46','#e4bc82','wood'],tower:['#798b83','#c8cabc','stone']};
export function makeRenderer(canvas,heroSprites={},propSprites={}){
 const c=canvas.getContext('2d'),sprite=spriteFactory(propSprites);
 const heroTiers=[100,75,50,25,0];
 function heroImage(health){
  const tier=heroTiers.find(t=>health>=t)??0,img=heroSprites[tier];
  return img&&img.complete&&img.naturalWidth>0?img:null;
 }
 let W=1,H=1,cam=1,cx=0,tilt=0,horizon=.24,particles=[],rings=[],flash=0,shake=0,punch=0,impactSquash=0,clock=0,state=null;
 const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
 function resize(w,h){W=w;H=h}
 function reset(){particles=[];rings=[];flash=shake=punch=impactSquash=0;cam=1;cx=tilt=0;}
 function projection(x,z,y=0){
  const p=18/Math.max(6,z+18),base=Math.min(W/22,H/11.4)*cam;
  const bend=Math.sin((state.distance+Math.max(-10,z))*.012)*1.6-Math.sin(state.distance*.012)*1.6;
  return {x:W/2+(x-cx+bend)*base*p,y:H*horizon+H*.51*p-y*base*p,s:base*p};
 }
 function shadow(x,y,sx,sy,opacity=.35){if(sx<1||sy<1)return;c.save();c.translate(x,y);c.scale(1,sy/sx);ellipse(c,0,0,sx,sx,(()=>{const gg=c.createRadialGradient(0,0,0,0,0,sx);gg.addColorStop(0,'rgba(25,42,27,'+opacity+')');gg.addColorStop(.5,'rgba(25,42,27,'+opacity*.58+')');gg.addColorStop(1,'rgba(25,42,27,0)');return gg})());c.restore()}
 function cloud(x,y,s){c.save();c.globalAlpha=.64;for(const [a,b,r] of [[-.8,.1,.65],[-.1,-.17,.85],[.7,.12,.62],[1.15,.22,.4]])ellipse(c,x+a*s,y+b*s,r*s,.31*s,'#fff8df');c.restore()}
 function sky(t){
  c.fillStyle=grad(c,0,0,0,H*.51,[[0,t.sky[0]],[1,t.sky[1]]]);c.fillRect(0,0,W,H);
  const sx=W*.79,sy=H*.105,r=H*.12,g=c.createRadialGradient(sx,sy,0,sx,sy,r);g.addColorStop(0,'#fff9ce');g.addColorStop(.35,'#ffefa6cc');g.addColorStop(1,'#ffeac000');ellipse(c,sx,sy,r,r,g);ellipse(c,sx,sy,H*.032,H*.032,'#fff6c4');
  for(let i=0;i<5;i++){const x=((hash(i+90)*W*1.4-clock*(2+i*.25)-cx*(i+1)+W*3)%(W*1.4))-W*.2;cloud(x,H*(.07+hash(i+14)*.12),H*(.025+hash(i+91)*.025))}
  for(let k=0;k<3;k++){c.beginPath();c.moveTo(0,H*.39);for(let x=0;x<=W+8;x+=8){const n=x/W;const yy=H*(.18+k*.038)+Math.sin(n*(5+k*2)+k*2-cx*.025)*H*(.04-k*.007)+Math.cos(n*15+k)*H*.013;c.lineTo(x,yy)}c.lineTo(W,H*.42);c.lineTo(0,H*.42);c.closePath();c.fillStyle=t.hills[k];c.fill()}
  for(let i=0;i<6;i++){const x=((hash(i+721)*W-clock*5*(i%2+1)+W*4)%(W+30));const y=H*(.12+hash(i+20)*.08);line(c,[[x-5,y+2],[x,y-1],[x+5,y+2]],'#566e7399',1.3)}
 }
 function scenery(i,side,z,theme){
  const seed=i*19+side*31,ix=themeIndex(Math.max(0,state.distance+z)),opts=[['tree','flowers','tree','sign'],['house','tree','mail','house'],['hay','shed','silo','windmill'],['rock','tower','tree','sign']][ix];
  const kind=opts[Math.floor(hash(seed+11)*opts.length)],x=side*(4.7+road(state,Math.max(0,state.distance+z))+hash(seed+2)*7);
  const size=kind==='house'?3.5:kind==='tower'?3.8:kind==='tree'?2.4:kind==='shed'?3:kind==='windmill'?3:kind==='silo'?2.5:kind==='sign'?1.6:1.1+hash(seed+18)*.6;
  const color=kind==='house'?['#e7bc81','#a8c5c2','#e2c0a6'][Math.floor(hash(seed+31)*3)]:kind==='shed'?'#b8664b':kind==='tree'?'#588c43':kind==='rock'?'#9ca698':'#b6a16f';
  return {x,z,r:size,kind,color,seed:hash(seed),name:kind==='sign'?(ix===0?'PICKLE FEST':ix===3?'DILL WITH IT':'DILL CO.') :kind==='shed'?'Barn':'',scenery:true}
 }
 function hill(t){
  c.fillStyle=grad(c,0,H*horizon,0,H,[[0,t.grass[0]],[.35,t.grass[1]],[1,t.grass[2]]]);c.fillRect(0,H*horizon,W,H*(1-horizon));
  const step=4,offset=state.distance%step,first=Math.floor(state.distance/step);
  for(let n=34+Math.ceil(state.size*4);n>=-5-Math.ceil(state.size);n--){const z=n*step-offset,z2=z+step;if(z2<-12)continue;const i=first+n;
   const w1=road(state,Math.max(0,state.distance+z))+2,w2=road(state,Math.max(0,state.distance+z2))+2;
   const a=projection(-w1,z),b=projection(w1,z),d=projection(-w2,z2),e=projection(w2,z2);
   if(a.y<0||d.y>H+4)continue;
   poly(c,[[a.x,a.y],[b.x,b.y],[e.x,e.y],[d.x,d.y]],i%2?rgba(t.grass[1],.29):rgba(t.grass[2],.17));
   // Uneven central grassy track, dirt verges and perspective mowing streaks.
   for(const side of [-1,1]){
    const q=projection(side*(w1-.55),z),r=projection(side*(w1+.35),z),u=projection(side*(w2+.35),z2),v=projection(side*(w2-.55),z2);
    poly(c,[[q.x,q.y],[r.x,r.y],[u.x,u.y],[v.x,v.y]],i%2?t.path[0]:t.path[1]);
    for(let lane=1;lane<=3;lane++){const lx=side*lane*3.05;const p1=projection(lx,z),p2=projection(lx+.18,z2),p3=projection(lx+.28,z2),p4=projection(lx+.12,z);poly(c,[[p1.x,p1.y],[p2.x,p2.y],[p3.x,p3.y],[p4.x,p4.y]],rgba(t.grass[2],.13))}
   }
   if(n<18)for(let j=0;j<9;j++){const xx=(hash(i*37+j)*2-1)*15,zz=z+hash(i*53+j+1)*step,q=projection(xx,zz);if(q.y>H*horizon&&q.y<H+5&&q.x>-5&&q.x<W+5){
    const s=q.s*(.07+hash(i+j)*.13);line(c,[[q.x-s*.8,q.y],[q.x,q.y-s],[q.x+s*.6,q.y]],rgba(shade(t.grass[2],.78),.55),Math.max(.6,s*.19));
    if(j%5===0)ellipse(c,q.x+s*.8,q.y-s*.4,s*.35,s*.25,'#f7e3a9a0');
   }}
  }
 }
 function prop(o){
  if(o.destroyed)return;
  const q=projection(o.x,o.z),s=q.s*o.r;
  if(q.y>H+s*2||q.y<H*horizon-5||q.x<-s*3||q.x>W+s*3||s<1)return;
  shadow(q.x+s*.22,q.y+s*.035,s*1.5,s*.42,o.scenery?.23:.39);
  const fog=clamp((o.z-40)/105,0,.6);
  c.save();c.translate(q.x,q.y);
  if(o.hit&&!o.scenery){const decay=Math.max(0,1-(clock-(o.hitAt??clock))*3);c.rotate(Math.sin(decay*17)*decay*.12)}
  c.globalAlpha=1-fog*.55;c.drawImage(sprite(o.kind,o.color,o.seed,o.name),-2*s,-3.35*s,4*s,4*s);
  c.restore();
  if(!o.scenery&&!o.hit&&o.z<35+state.size*8){
   const good=state.size>=o.need,near=clamp(1-o.z/42,.15,1),r=clamp(s*.15,2,6);
   c.save();c.globalAlpha=near;ellipse(c,q.x,q.y+s*.18,r*1.45,r*.62,good?'#dfff9d':'#ff9771');
   if(o.z<22+state.size*8&&s>9){const font=clamp(s*.46,10,15),text=o.need===Infinity?'TOO BIG':o.need.toFixed(1)+'m';c.font='800 '+font+'px system-ui';c.textAlign='center';c.textBaseline='middle';const w=c.measureText(text).width+12;rr(c,q.x-w/2,q.y+s*.25+4,w,font+5,5,good?'#244e34de':'#64392ddd');c.fillStyle=good?'#e4ffa7':'#ffe1bf';c.fillText(text,q.x,q.y+s*.25+4+(font+5)/2)}c.restore();
  }
 }
 function pickle(){
  const q=projection(state.x,0),unit=q.s*Math.max(1.03,state.size),s=Math.min(unit,Math.min(W*.31,H*.23));
  const rx=s*1.53*(1+impactSquash*.08),ry=s*.72*(1-impactSquash*.14),x=q.x,y=q.y-state.jump*q.s-ry;
  shadow(x+s*.17,q.y,s*1.83,s*.45,clamp(.48-state.jump*.07,.12,.48));
  const hero=heroImage(state.health);
  if(hero){
   c.save();c.translate(x,y);
   c.rotate(clamp(state.vx*.035,-.2,.2)+Math.sin(clock*11)*impactSquash*.09);
   c.drawImage(hero,-rx,-ry,rx*2,ry*2);
   c.restore();return;
  }
  c.save();c.translate(x,y);c.rotate(clamp(state.vx*.035,-.2,.2)+Math.sin(clock*11)*impactSquash*.09);
  const damage=(100-state.health)/100,phase=state.angle;
  c.beginPath();for(let i=0;i<=64;i++){const a=i/64*TAU,noise=1+.021*Math.sin(a*9+phase)+damage*.033*Math.sin(a*17+1);const xx=Math.cos(a)*rx*noise,yy=Math.sin(a)*ry*noise;i?c.lineTo(xx,yy):c.moveTo(xx,yy)}c.closePath();
  c.save();c.clip();
  const skin=c.createRadialGradient(-rx*.32,-ry*.56,0,0,ry*.16,rx*1.08);skin.addColorStop(0,'#f0f6a0');skin.addColorStop(.17,'#b6db61');skin.addColorStop(.46,'#82b83d');skin.addColorStop(.73,'#497e2d');skin.addColorStop(1,'#174c32');c.fillStyle=skin;c.fillRect(-rx*1.2,-ry*1.2,rx*2.4,ry*2.4);
  for(let i=0;i<11;i++){const a=phase+i*TAU/11;if(Math.cos(a)<0)continue;const py=Math.sin(a)*ry;c.beginPath();c.moveTo(-rx,py*.28);c.bezierCurveTo(-rx*.55,py,rx*.45,py*1.13,rx,py*.45);c.strokeStyle=i%2?'#264f2c48':'#ecf78d50';c.lineWidth=ry*.12;c.stroke()}
  for(let i=0;i<94;i++){
   const px=(hash(i*13+1)*2-1)*rx*.96,a=phase+hash(i*23+2)*TAU;if(Math.cos(a)<0)continue;
   const py=Math.sin(a)*ry*.94*Math.sqrt(1-(px/rx)**2),r=ry*(.045+hash(i+71)*.055),light=Math.cos(a);
   ellipse(c,px+r*.15,py+r*.26,r*1.2,r,'#234f2980');const bump=c.createRadialGradient(px-r*.35,py-r*.4,0,px,py,r*1.3);bump.addColorStop(0,'#d5e982');bump.addColorStop(.5,'#7fae42');bump.addColorStop(1,'#386c2e');ellipse(c,px,py,r,r*.83,bump);
   if(light>.35)ellipse(c,px-r*.26,py-r*.29,r*.22,r*.13,'#ffffc7bb');
  }
  // Wet surface sheen and deep, progressive bruising.
  c.beginPath();c.ellipse(-rx*.24,-ry*.48,rx*.59,ry*.19,-.08,Math.PI*1.1,Math.PI*1.92);c.strokeStyle='#fffbd68c';c.lineWidth=ry*.07;c.lineCap='round';c.stroke();
  if(damage>.08)for(let i=0;i<Math.ceil(damage*8);i++){
   const px=(hash(i+92)*2-1)*rx*.83,py=(hash(i+172)*2-1)*ry*.72,rrr=ry*(.14+damage*.17);
   const bruise=c.createRadialGradient(px,py,0,px,py,rrr);bruise.addColorStop(0,'#715132a0');bruise.addColorStop(1,'#795e3600');ellipse(c,px,py,rrr,rrr,bruise);
   const path=[[px,py-rrr],[px+rrr*.38,py-rrr*.16],[px-rrr*.16,py+rrr*.37],[px+rrr*.45,py+rrr]];line(c,path,'#264c2b',Math.max(.6,ry*.035));line(c,path.map(([a,b])=>[a+ry*.025,b+ry*.02]),'#d4e49b80',Math.max(.45,ry*.018));
   if(damage>.48&&i%2===0){ellipse(c,px,py,rrr*.65,rrr*.5,'#d5df88');for(let j=0;j<3;j++)ellipse(c,px+(j-1)*rrr*.28,py,rrr*.09,rrr*.18,'#f9f2bd')}
  }
  c.restore();c.strokeStyle='#315c2c';c.lineWidth=Math.max(1,s*.025);c.stroke();c.restore();
 }
 function impact(o,hit,s){
  const q=projection(o.x,o.z,o.r*.45),p=projection(s.x,0,s.jump),mat=hit?['#4c8e31','#c1df67','juice']:(mats[o.kind]||mats.crate),power=clamp(o.r*.7+.6,.8,2.5),count=reduced?10:Math.floor(24+power*13);
  for(let i=0;i<count;i++){const a=hash(i*71+clock*43)*TAU,v=(45+hash(i*39+clock)*160)*power;particles.push({x:hit?p.x:q.x,y:hit?p.y:q.y,vx:Math.cos(a)*v,vy:-Math.abs(Math.sin(a)*v)-25,life:.48+hash(i+clock*10)*.65,t:0,rot:a,spin:(hash(i*9)-.5)*13,color:mat[i%2],kind:i%5===0?'dust':mat[2],size:clamp(q.s*o.r*.12,3,18)*(.5+hash(i+4))})}
  if(!reduced)rings.push({x:hit?p.x:q.x,y:hit?p.y:q.y,t:0,life:.35,r:12+power*12,color:hit?'#e5f29a':'#fff5c6'});
  if(particles.length>300)particles.splice(0,particles.length-300);
  o.hitAt=clock;shake=reduced?0:(hit?12:4+power*2);punch=reduced?0:(hit?.045:.025+power*.015);flash=hit?.7:0;impactSquash=1;
 }
 function fx(dt,active){
  for(const r of rings){const a=1-r.t/r.life;c.save();c.globalAlpha=a*.7;c.strokeStyle=r.color;c.lineWidth=2+a*2;c.beginPath();c.ellipse(r.x,r.y,r.r*(1+r.t*7),r.r*(.3+r.t*2),0,0,TAU);c.stroke();c.restore()}
  for(const p of particles){const a=Math.max(0,1-p.t/p.life);c.save();c.translate(p.x,p.y);c.rotate(p.rot);c.globalAlpha=a;
   if(p.kind==='dust'){const r=p.size*(1+p.t*2.6);const g=c.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,'#f5e1b67a');g.addColorStop(1,'#f5e1b600');ellipse(c,0,0,r,r*.75,g)}
   else if(p.kind==='juice'){ellipse(c,0,0,p.size*.58,p.size*.84,p.color);ellipse(c,-p.size*.13,-p.size*.25,p.size*.14,p.size*.18,'#f1ffb8')}
   else if(p.kind==='leaf'){poly(c,[[-p.size,0],[0,-p.size*.5],[p.size,0],[0,p.size*.5]],p.color);line(c,[[-p.size,0],[p.size,0]],'#315f34',.8)}
   else if(p.kind==='wood'){rr(c,-p.size*.9,-p.size*.2,p.size*1.8,p.size*.4,1,p.color);line(c,[[-p.size*.7,-p.size*.09],[p.size*.6,-p.size*.09]],'#fff4c580',.8)}
   else{poly(c,[[-p.size*.7,-p.size*.3],[p.size*.3,-p.size*.65],[p.size*.8,p.size*.15],[0,p.size*.6]],p.color);line(c,[[-p.size*.6,-p.size*.3],[p.size*.3,-p.size*.65]],'#ffffff80',1)}
   c.restore();
  }
  if(active){for(const p of particles){p.t+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=350*dt;p.rot+=p.spin*dt}particles=particles.filter(p=>p.t<p.life);for(const r of rings)r.t+=dt;rings=rings.filter(r=>r.t<r.life);shake=Math.max(0,shake-dt*38);flash=Math.max(0,flash-dt*2.4);punch*=Math.exp(-dt*8);impactSquash*=Math.exp(-dt*6)}
 }
 function render(s,dt,mode){
  state=s;const active=mode==='play';if(active||mode==='menu')clock+=dt;
  if(active){cam=mix(cam,1/(1+Math.max(0,s.size-.68)*.3)+punch,Math.min(1,dt*4));cx=mix(cx,s.x*.40,Math.min(1,dt*4));tilt=mix(tilt,reduced?0:s.vx*.0028,Math.min(1,dt*4));}
  const t=THEMES[themeIndex(s.distance)];horizon=.23+Math.min(.035,s.speed*.0008);
  sky(t);c.save();c.translate(W/2,H/2);c.rotate(tilt);c.translate(-W/2,-H/2);
  if(shake&&!reduced)c.translate(Math.sin(clock*103)*shake*.6,Math.cos(clock*89)*shake*.45);
  hill(t);
  const props=s.objects.slice(),start=Math.floor(s.distance/13);
  for(let i=start-1;i<start+11+s.size*1.2;i++){const z=i*13-s.distance;if(z<-10)continue;for(const side of [-1,1])props.push(scenery(i,side,z,t))}
  props.sort((a,b)=>b.z-a.z);
  for(const o of props)if(o.z>=0)prop(o);pickle();for(const o of props)if(o.z<0)prop(o);
  fx(dt,active);c.restore();
  if(flash){c.fillStyle='rgba(255,122,74,'+flash*.22+')';c.fillRect(0,0,W,H)}
  const vign=c.createRadialGradient(W*.5,H*.44,Math.min(W,H)*.23,W*.5,H*.55,Math.max(W,H)*.7);vign.addColorStop(0,'#162c1800');vign.addColorStop(1,'#162c1855');c.fillStyle=vign;c.fillRect(0,0,W,H);
 }
 return {resize,reset,render,impact};
}