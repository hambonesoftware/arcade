export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
// r: half the width in metres. need: how big the pickle must be to smash it. Each step is only a little bigger than the last.
export const TYPES=[
 {name:'Flower pot',r:.34,need:.42,points:40,color:'#d97642',kind:'pot'},
 {name:'Garden gnome',r:.34,need:.55,points:50,color:'#c8463a',kind:'gnome'},
 {name:'Watermelon',r:.44,need:.66,points:60,color:'#4f8a3c',kind:'melon'},
 {name:'House plant',r:.5,need:.76,points:70,color:'#5c9448',kind:'plant'},
 {name:'Crate',r:.55,need:.88,points:80,color:'#b98952',kind:'crate'},
 {name:'Barrel',r:.6,need:1.02,points:95,color:'#8f5f38',kind:'barrel'},
 {name:'Fence',r:.85,need:1.2,points:115,color:'#e8d4ad',kind:'fence'},
 {name:'Trash can',r:.85,need:1.42,points:150,color:'#7a9590',kind:'bin'},
 {name:'Hay bale',r:1,need:1.68,points:190,color:'#d8b25c',kind:'hay'},
 {name:'Boulder',r:1.12,need:1.98,points:240,color:'#85938b',kind:'rock'},
 {name:'Outhouse',r:1.1,need:2.3,points:310,color:'#9a7350',kind:'outhouse'},
 {name:'Tree',r:1.5,need:2.65,points:400,color:'#508c45',kind:'tree'},
 {name:'Car',r:2.1,need:3.05,points:520,color:'#f08062',kind:'car',turn:true},
 {name:'Tractor',r:2.1,need:3.5,points:660,color:'#c9503c',kind:'tractor',turn:true},
 {name:'Ice cream van',r:2.3,need:4,points:850,color:'#f4b8c4',kind:'van',turn:true},
 {name:'Shed',r:2.5,need:4.5,points:1050,color:'#d9a36a',kind:'shed'},
 {name:'Silo',r:2.1,need:5.1,points:1350,color:'#b9c0bb',kind:'silo'},
 {name:'Barn',r:3.5,need:5.7,points:1750,color:'#a94d46',kind:'shed',model:'barn'},
 {name:'House',r:3.7,need:6.3,points:2200,color:'#e7bc81',kind:'house',model:'houseFar'},
 {name:'Windmill',r:3.2,need:6.9,points:2700,color:'#d1c39e',kind:'windmill'},
 {name:'Stone tower',r:4.1,need:7.5,points:3400,color:'#95a2a9',kind:'tower'}
];
export const MIN=.35,MAX=8;
// No pickle is ever big enough for the jar. It is always the tallest thing around.
export const JAR={name:'Giant pickle jar',need:Infinity,points:0,color:'#b9c46a',kind:'jar'};
export const jarFor=size=>({...JAR,r:1.7+size*.62});
// Half the width the pickle sweeps.
export const reach=size=>size*.68;
export const newRun=()=>({x:0,vx:0,size:.68,health:100,score:0,distance:0,speed:10,angle:0,jump:0,jv:0,combo:0,broken:0,peak:.68,dead:false,objects:[],next:7,road:[10,10,10],pace:1,guard:0,slide:null});
// The hill is 20 m wide at first and opens out as the pickle and the things on it grow.
export const roomFor=size=>10+Math.max(0,size-.68)*3.1;
export const STRETCH=32;
export function road(s,d){
 const at=Math.max(0,d/STRETCH+1),i=Math.floor(at);
 while(s.road.length<i+2){const last=s.road[s.road.length-1];s.road.push(last+clamp(roomFor(Math.min(MAX,s.size*1.15))-last,-1.5,4));}
 const u=at-i;return s.road[i]+(s.road[i+1]-s.road[i])*u*u*(3-2*u);
}
// A steady few centimetres a time. Things near its own size help most, little ones hardly at all.
export const grow=(size,need)=>Math.min(MAX,size+.052*Math.min(1,need/size)**1.5);
// Ten smashes in a row mend a little damage, because a big pickle now takes a while to earn.
export const MEND=8;
export function impact(s,o){
 if(s.dead||o.hit)return null;
 o.hit=true;
 if(s.size+1e-8>=o.need){
  s.combo++;const gain=Math.round(o.points*(1+Math.min(s.combo-1,12)*.12)),before=s.size;
  s.score+=gain;s.broken++;
  s.size=grow(s.size,o.need);s.peak=Math.max(s.peak,s.size);
  const mend=s.combo%10===0?Math.min(MEND,100-s.health):0;s.health+=mend;
  // The first time something new is within reach.
  const fresh=TYPES.find(t=>t.need>before&&t.need<=s.size&&t.need>(s.told||0));if(fresh)s.told=fresh.need;
  return {kind:'break',gain,mend,fresh:fresh?.name};
 }
 const damage=o.need===Infinity?25:Math.round(clamp(10+22*(o.need/s.size-1),10,28));
 s.health=Math.max(0,s.health-damage);s.size=Math.max(MIN,s.size*(1-damage/260));
 s.combo=0;s.jv=5+Math.sqrt(s.size)*2;s.jump=Math.max(.1,s.jump);s.pace=.35;s.dead=s.health<=0;
 // It does not budge, so the pickle bounces back and rolls round it on a side with room.
 const clear=s.size*.92+.1,limit=road(s,s.distance+o.z)-reach(s.size),solid=s.objects.filter(q=>q.need>s.size&&Math.abs(q.z-o.z)<q.r+o.r+1);if(!solid.includes(o))solid.push(o);
 const ways=solid.flatMap(q=>[q.x-q.r-clear,q.x+q.r+clear]).filter(x=>Math.abs(x)<=limit&&solid.every(q=>Math.abs(x-q.x)>=q.r+clear-.01));
 if(o.lane!==undefined)ways.push(o.lane);
 if(ways.length)s.slide={x:ways.reduce((a,b)=>Math.abs(b-s.x)<Math.abs(a-s.x)?b:a),back:.22};
 else s.vx+=(s.x<=o.x?-1:1)*2.1;
 return {kind:'hit',damage,never:o.need===Infinity};
}
export const pull=size=>5.5+size*1.55;
export const topSpeed=s=>10+Math.min(4,s.distance*.0035)+s.size*.8;
export function advance(s,dt,steer){
 if(s.dead)return [];
 const events=[];
 s.pace=Math.min(1,s.pace+dt*.55);s.guard=Math.max(0,s.guard-dt);s.speed=topSpeed(s)*s.pace;
 if(s.jump>0||s.jv>0){s.jump+=s.jv*dt;s.jv-=19*dt;if(s.jump<=0){s.jump=0;s.jv=0;}}
 const limit=road(s,s.distance)-reach(s.size);
 let move=s.speed*dt;
 if(s.slide){
  const {x}=s.slide,step=(4+s.size*2.6)*dt;s.vx=Math.sign(x-s.x)*(3+s.size);
  s.slide.back-=dt;move=s.slide.back>0?-s.speed*.9*dt:0;
  if(Math.abs(x-s.x)<=step){s.x=x;s.vx=0;s.slide=null;s.guard=.6;}else s.x+=Math.sign(x-s.x)*step;
 }else{
  s.vx+=(clamp(steer,-1,1)*pull(s.size)-s.vx)*Math.min(1,dt*4.8);
  s.x+=s.vx*dt;if(Math.abs(s.x)>limit){s.x=clamp(s.x,-limit,limit);s.vx*=.4;}
 }
 s.distance+=move;s.angle+=move/Math.max(.4,s.size);
 for(const o of s.objects){
  const old=o.z;o.z-=move;if(s.slide||move<0)continue;
  const contact=s.size*.52+o.r*.45;
  if(!o.hit&&old>=-contact&&o.z<=contact&&o.z>=-contact-move&&Math.abs(s.x-o.x)<o.r+reach(s.size)){
   // Just after a knock, big things are only brushed past.
   if(s.guard>0&&o.need>s.size)continue;
   const e=impact(s,o);if(e)events.push({...e,o});if(s.dead||s.slide)break;
  }
 }
 const behind=-(15+s.size*7);s.objects=s.objects.filter(o=>o.z>behind);
 return events;
}
export const gap=size=>9.5+size*3;
export const view=size=>50+size*13;
// One row of things. There is always a way through: a lane with something smashable in it, clear of everything too big.
export function row(s,z,rng=Math.random){
 const size=s.size,wide=road(s,s.distance+z),me=reach(size),shift=Math.min(wide*.5,.5*gap(size)/topSpeed(s)*pull(size)),from=s.safeLane??0;
 const lane=clamp(from+(rng()-.5)*2*shift,-(wide-me-.4),wide-me-.4);s.safeLane=lane;
 const ready=TYPES.filter(t=>t.need<=size),close=ready.filter(t=>t.need>=size*.42),can=close.length?close:ready.slice(-4),cannot=TYPES.filter(t=>t.need>size&&t.need<=size*1.75);
 const pick=pool=>pool[Math.min(pool.length-1,Math.floor(rng()*pool.length))]||TYPES[0];
 const put=(t,x)=>({...t,x,z:z+(rng()-.5)*Math.min(3,gap(size)*.12),hit:false,seed:rng(),lane}),out=[put(pick(can),lane)];
 const plan=[];if(size>1.3&&rng()<(size>5?.7:.3))plan.push(jarFor(size));
 if(cannot.length&&rng()<.85)plan.push(pick(cannot));if(cannot.length&&s.distance>260&&rng()<.4)plan.push(pick(cannot));
 const total=3+(s.distance>240?1:0)+(size>3&&rng()<.5?1:0);while(plan.length<total-1)plan.push(pick(rng()<.8?can:ready));
 for(const t of plan)for(let n=0;n<14;n++){
  const edge=wide-t.r-.3,x=clamp((rng()*2-1)*edge,-edge,edge);
  if(out.some(o=>Math.abs(o.x-x)<o.r+t.r+.5)||t.need>size*.97&&Math.abs(x-lane)<t.r+me+.5)continue;
  out.push(put(t,x));break;
 }
 return out;
}
// Keep the hill stocked as far as the camera can see.
export function stock(s){while(s.next-s.distance<view(s.size)){s.objects.push(...row(s,s.next-s.distance));s.next+=gap(s.size);}}
export function addScore(board,initials,score,distance){
 const name=String(initials).toUpperCase().replace(/[^A-Z]/g,'');
 if(name.length!==3||!Number.isFinite(score)||score<0)return null;
 return [...board,{name,score:Math.floor(score),distance:Math.floor(distance)}].sort((a,b)=>b.score-a.score||b.distance-a.distance).slice(0,10);
}
