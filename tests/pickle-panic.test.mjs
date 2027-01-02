import test from 'node:test';
import assert from 'node:assert/strict';
import {newRun,impact,advance,row,stock,road,reach,roomFor,view,jarFor,TYPES,MAX,addScore} from '../pickle-panic/core.js';
const named=(name,x=0,z=1)=>({...TYPES.find(t=>t.name===name),x,z,hit:false});
const dice=seed=>()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
const at=size=>{const s=newRun();s.size=size;s.road=[roomFor(size)];return s;};
test('there are plenty of things to hit, each needing only a slightly bigger pickle',()=>{
 assert.ok(TYPES.length>=20);assert.equal(new Set(TYPES.map(t=>t.name)).size,TYPES.length);
 TYPES.slice(1).forEach((t,i)=>{const step=t.need/TYPES[i].need;assert.ok(step>1&&step<1.35,t.name+' '+step);assert.ok(t.points>TYPES[i].points);});
 assert.ok(TYPES.at(-1).need<MAX,'the largest pickle can smash everything but the jar');
});
test('the pickle grows a little at a time, and small things stop helping a big one',()=>{
 const s=newRun();assert.equal(impact(s,named('Flower pot')).kind,'break');assert.ok(s.size>.68&&s.size<.75);
 const big=at(5);impact(big,named('Flower pot'));assert.ok(big.size-5<.005);impact(big,named('Shed'));assert.ok(big.size>5.03&&big.size<5.1);
 const top=at(MAX);impact(top,named('Stone tower'));assert.equal(top.size,MAX);
});
test('no pickle can break the giant jar, however big, and it always towers over the pickle',()=>{
 for(const size of [1.5,4,MAX]){const s=at(size),o={...jarFor(size),x:0,z:1,hit:false},e=impact(s,o);assert.equal(e.kind,'hit');assert.equal(e.never,true);assert.equal(s.health,75);assert.equal(s.score,0);assert.ok(o.r*2*1.1>size);}
});
test('oversized things hurt, never score twice, and the pickle rolls round them',()=>{
 const s=at(2),o=named('Barn',1,1);const e=impact(s,o);assert.ok(e.damage>=10&&e.damage<=28);assert.equal(s.health,100-e.damage);assert.ok(s.size<2&&s.size>1.7);assert.ok(s.jv>0);assert.equal(impact(s,o),null);
 o.z=3;s.objects=[o];for(let i=0;i<400&&o.z>-3;i++)advance(s,1/60,0);assert.ok(o.z<=-3,'past it');assert.equal(s.health,100-e.damage,'hurt once');assert.ok(Math.abs(s.x-o.x)>=o.r+reach(s.size)-.05,'round it, not through it');
 while(!s.dead)impact(s,named('Stone tower'));assert.equal(s.health,0);assert.equal(impact(s,named('Flower pot')),null);
});
test('ten smashes in a row mend a little damage',()=>{const s=newRun();s.health=50;for(let i=0;i<10;i++)impact(s,named('Flower pot'));assert.equal(s.health,58);});
test('steering is gradual and bounded, and a fast pickle cannot jump through things',()=>{
 const s=newRun();for(let i=0;i<300;i++)advance(s,.016,1);assert.ok(s.x>0&&s.x<=10);
 s.x=0;s.vx=0;s.objects=[named('Flower pot',0,1.1)];for(let i=0;i<20;i++)advance(s,.016,0);assert.equal(s.broken,1);assert.ok(s.distance>20);
});
test('the hill widens with the pickle, smoothly, and every row leaves a way past what is too big',()=>{
 for(const size of [.68,1.5,3,5,MAX]){const rng=dice(Math.round(size*100));const s=at(size);s.distance=500;let jars=0;
  for(let i=0;i<200;i++){const a=row(s,20,rng),wide=road(s,520),lane=s.safeLane;assert.ok(a[0].need<=size);assert.ok(Math.abs(lane)+reach(size)<=wide);
   for(const o of a){assert.ok(Math.abs(o.x)+o.r<=wide,'on the hill');if(o.need>size){assert.ok(Math.abs(o.x-lane)>=o.r+reach(size),'the lane is clear');jars+=o.kind==='jar';}}
   for(const p of a)for(const q of a)if(p!==q)assert.ok(Math.abs(p.x-q.x)>p.r+q.r,'nothing overlaps');}
  if(size>1.3)assert.ok(jars>20,'jars at '+size);}
 assert.ok(roomFor(MAX)>roomFor(.68)*3);const s=newRun();s.size=4;let last=road(s,0);for(let d=1;d<900;d++){const w=road(s,d);assert.ok(Math.abs(w-last)<.4);last=w;}assert.ok(last>20);
});
test('a steady player gets all the way up, slowly and evenly',()=>{
 const s=newRun(),rng=dice(11),when={};let t=0;while(s.size<MAX&&t<900){while(s.next-s.distance<view(s.size)){s.objects.push(...row(s,s.next-s.distance,rng));s.next+=9.5+s.size*3;}
  const next=s.objects.filter(o=>o.z>-o.r*.45-s.size*.52).sort((a,b)=>a.z-b.z)[0];advance(s,1/60,Math.max(-1,Math.min(1,((next?.lane??s.x)-s.x)*1.5)));assert.ok(!s.dead,'survives by following the clear lane');t+=1/60;for(let m=1;m<=MAX;m++)if(s.size>=m)when[m]??=t;}
 assert.equal(s.size,MAX);assert.ok(when[2]>30&&when[MAX]>200,JSON.stringify(when));for(let m=3;m<=MAX;m++)assert.ok(when[m]-when[m-1]>20,'metre '+m);
});
test('scoreboard validates three letters, sorts and caps top ten',()=>{
 let b=[];for(let i=0;i<15;i++)b=addScore(b,'abc',i*50,i);assert.equal(b.length,10);assert.equal(b[0].name,'ABC');assert.equal(b[0].score,700);assert.equal(addScore(b,'AB',900,1),null);assert.equal(addScore(b,'123',900,1),null);
});