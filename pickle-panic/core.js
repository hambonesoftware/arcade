export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const TYPES=[
 {name:'Flower pot',r:.34,need:.42,points:40,color:'#d97642',kind:'pot'},
 {name:'Crate',r:.55,need:.78,points:75,color:'#b98952',kind:'crate'},
 {name:'Fence',r:.75,need:1.16,points:110,color:'#e8d4ad',kind:'fence'},
 {name:'Trash can',r:.85,need:1.55,points:170,color:'#7a9590',kind:'bin'},
 {name:'Boulder',r:1.12,need:2.15,points:260,color:'#85938b',kind:'rock'},
 {name:'Tree',r:1.45,need:2.95,points:430,color:'#508c45',kind:'tree'},
 {name:'Car',r:2.1,need:4.0,points:650,color:'#f08062',kind:'car'},
 {name:'Shed',r:2.65,need:5.35,points:1000,color:'#d9a36a',kind:'shed'},
 {name:'Barn',r:3.5,need:7.0,points:1750,color:'#a94d46',kind:'shed'},
 {name:'Stone tower',r:4.2,need:9.5,points:2700,color:'#95a2a9',kind:'tower'}
];
export function newRun(){return {x:0,vx:0,size:.68,health:100,score:0,distance:0,speed:12,angle:0,jump:0,jv:0,combo:0,broken:0,peak:.68,dead:false,objects:[],next:6};}
export function impact(s,o){
 if(s.dead||o.hit)return null;
 o.hit=true;
 if(s.size+1e-8>=o.need){
  s.combo++;const gain=Math.round(o.points*(1+Math.min(s.combo-1,12)*.12));
  s.score+=gain;s.broken++;
  s.size=Math.min(13,s.size+(.075+o.need*.105));s.peak=Math.max(s.peak,s.size);
  return {kind:'break',gain};
 }
 const damage=Math.round(clamp(12+25*(o.need/s.size-1),12,42));
 s.health=Math.max(0,s.health-damage);s.size=Math.max(.35,s.size*(1-damage/180));
 s.combo=0;s.jv=5.5+damage*.065;s.jump=Math.max(.1,s.jump);
 s.vx+=(s.x<=o.x?-1:1)*2.1;s.dead=s.health<=0;
 return {kind:'hit',damage};
}
export function advance(s,dt,steer){
 if(s.dead)return [];
 const events=[];s.speed=12+Math.min(19,s.distance*.012)+Math.min(5,s.size*.55);
 const limit=10-Math.min(3,s.size*.25);
 s.vx+=(clamp(steer,-1,1)*5.5-s.vx)*Math.min(1,dt*4.8);
 s.x=clamp(s.x+s.vx*dt,-limit,limit);
 if(s.x===limit||s.x===-limit)s.vx*=.4;
 const move=s.speed*dt;s.distance+=move;s.angle+=move/Math.max(.4,s.size);
 if(s.jump>0||s.jv>0){s.jump+=s.jv*dt;s.jv-=19*dt;if(s.jump<=0){s.jump=0;s.jv=0;}}
 for(const o of s.objects){
  const old=o.z;o.z-=move;
  const contact=Math.min(2.8,s.size*.52+o.r*.45);
  if(!o.hit&&old>=-contact&&o.z<=contact&&o.z>=-contact-move&&Math.abs(s.x-o.x)<o.r+s.size*.68&&s.jump<1.5+o.r*.55){
   const e=impact(s,o);if(e)events.push({...e,o});if(s.dead)break;
  }
 }
 s.objects=s.objects.filter(o=>o.z>-15);
 return events;
}
export function row(s,z,rng=Math.random){
 const unlocked=TYPES.filter(t=>t.need<=Math.max(1.2,s.size*1.12));
 const risky=TYPES.filter(t=>t.need>s.size&&t.need<=Math.max(3,s.size*2.2));
 const safe=unlocked.filter(t=>t.need<=s.size);
 const lanes=[-7.8,-3.9,0,3.9,7.8];
 const near=lanes.filter(x=>Math.abs(x-(s.safeLane??0))<=3.9);const safeX=near[Math.floor(rng()*near.length)];s.safeLane=safeX;
 const other=lanes.filter(x=>x!==safeX);for(let i=other.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[other[i],other[j]]=[other[j],other[i]];}
 const chosen=[safeX,...other.slice(0,2+(s.distance>240?1:0))];
 return chosen.map((x,i)=>{
  const pool=i===0?safe:(i===1&&risky.length&&rng()<.82?risky:unlocked);
  const t=pool[Math.floor(rng()*pool.length)]||TYPES[0];
  return {...t,x:x+(rng()-.5)*.65,z:z+rng()*1.4,hit:false,seed:rng()};
 });
}
export function addScore(board,initials,score,distance){
 const name=String(initials).toUpperCase().replace(/[^A-Z]/g,'');
 if(name.length!==3||!Number.isFinite(score)||score<0)return null;
 return [...board,{name,score:Math.floor(score),distance:Math.floor(distance)}].sort((a,b)=>b.score-a.score||b.distance-a.distance).slice(0,10);
}