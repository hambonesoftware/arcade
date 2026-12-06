import test from 'node:test';
import assert from 'node:assert/strict';
import {newRun,impact,advance,row,TYPES,addScore} from '../pickle-panic/core.js';
const obstacle=(i,x=0,z=1)=>({...TYPES[i],x,z,hit:false});
test('a small pickle crushes pots, earns points and grows enough to break crates',()=>{
 const s=newRun();assert.equal(impact(s,obstacle(0)).kind,'break');assert.ok(s.size>.78);
 assert.equal(impact(s,obstacle(1)).kind,'break');assert.ok(s.score>115);assert.equal(s.health,100);
});
test('oversized obstacles damage and shrink the pickle, bounce it and never score twice',()=>{
 const s=newRun(),o=obstacle(9);const e=impact(s,o);assert.equal(e.kind,'hit');assert.ok(e.damage>=12&&e.damage<=42);assert.equal(s.health,100-e.damage);assert.ok(s.size<.68);assert.ok(s.jv>0);assert.equal(s.score,0);assert.equal(impact(s,o),null);
 while(!s.dead)impact(s,obstacle(9));assert.equal(s.health,0);assert.equal(impact(s,obstacle(0)),null);
});
test('steering is gradual and bounded, speed advances, collision cannot tunnel at frame speed',()=>{
 const s=newRun();for(let i=0;i<100;i++)advance(s,.016,1);assert.ok(s.x>0&&s.x<=10);
 s.x=0;s.vx=0;s.objects=[obstacle(0,0,1.1)];for(let i=0;i<20;i++)advance(s,.016,0);assert.equal(s.broken,1);assert.ok(s.distance>20);
});
test('every generated row provides a reachable breakable obstacle and risk',()=>{
 const s=newRun();let last=0;
 for(let i=0;i<50;i++){const a=row(s,30);assert.ok(a[0].need<=s.size);assert.ok(Math.abs(s.safeLane-last)<=3.91);last=s.safeLane;assert.equal(new Set(a.map(o=>o.x)).size,a.length);}
 s.size=10;assert.ok(row(s,30).every(o=>o.need<=10));
});
test('scoreboard validates three letters, sorts and caps top ten',()=>{
 let b=[];for(let i=0;i<15;i++)b=addScore(b,'abc',i*50,i);assert.equal(b.length,10);assert.equal(b[0].name,'ABC');assert.equal(b[0].score,700);assert.equal(addScore(b,'AB',900,1),null);assert.equal(addScore(b,'123',900,1),null);
});