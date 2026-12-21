import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newRun,advance,row} from '../repo-rally/core.js';
const run=(s,frames,input=0)=>Array.from({length:frames},()=>advance(s,1/60,input)).flat();
test('all pursuit vehicles enter behind the player and close from the rear',()=>{
 const s=newRun();
 for(let d=10;d<80;d+=10)row(s,d);
 assert.equal(s.objects.filter(o=>o.type==='pursuer').length,1);
 s.objects=s.objects.filter(o=>o.type==='pursuer');
 const van=s.objects[0];
 assert.ok(van.z<0);
 run(s,180);
 assert.ok(s.speed>24);
 const gap=-van.z;
 run(s,60);
 assert.ok(-van.z<gap);
 const events=run(s,160);
 assert.equal(events.filter(e=>e.kind==='caught').length,1);
 assert.ok(van.z<0&&s.debt>5000);
});
test('swerve forces the van to brake and miss',()=>{
 const s=newRun(),van=s.objects[0];
 s.speed=26;van.speed=28;van.z=-3.15;van.x=0;
 const events=run(s,60,1);
 assert.equal(events.length,0);
 assert.ok(s.x>van.x&&van.z<-4);
});
test('smashing a stall boosts speed and opens a gap',()=>{
 const s=newRun(),van=s.objects[0];
 s.speed=26;van.speed=27;van.z=-4;van.x=0;
 s.objects.push({type:'breaker',kind:'stall',x:0,z:1});
 const events=run(s,40);
 assert.deepEqual(events.map(e=>e.kind),['break']);
 assert.ok(s.speed>27&&van.z<-6);
});
test('a single arch breaks pursuit, reduces heat and delays reinforcements',()=>{
 const s=newRun();s.heat=3;s.reinforce=0;
 s.objects.push({type:'cooldown',x:0,z:1,r:1.4});
 const events=run(s,200);
 assert.deepEqual(events.map(e=>e.kind),['escape']);
 assert.ok(s.heat<1.5&&!s.objects.some(o=>o.type==='pursuer'));
 run(s,70);assert.ok(s.objects.some(o=>o.type==='pursuer'&&o.z<0));
});
test('high heat has a bounded fleet with no oncoming spawns',()=>{
 const s=newRun(),seen=new Set();s.heat=5;s.reinforce=0;
 for(let i=0;i<3600;i++){
  advance(s,1/60,Math.sin(i/30));
  const cars=s.objects.filter(o=>o.type==='pursuer');
  assert.ok(cars.length<=3);
  for(const car of cars){
   assert.ok(car.speed>=0&&car.z<=-car.contact);
   seen.add(car.kind);
  }
 }
 assert.equal(seen.size,3);
});
