import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newRun,advance,row,TOP,NITRO_TOP,BLOWN_TOP} from '../repo-rally/core.js';
import {roadProfile,centre,bypassAt,tunnelAt,laneLimit,LAP} from '../repo-rally/route.js';
const run=(s,frames,input={})=>Array.from({length:frames},()=>advance(s,1/60,input)).flat();
const kinds=events=>events.map(e=>e.kind);
// A quiet road: no random spawns, just what each test puts there.
function quiet(){const s=newRun();s.spawns=false;s.objects=s.objects.filter(o=>o.type==='pursuer');return s;}
const cop=(s,extra)=>{const c=s.objects.find(o=>o.type==='pursuer');Object.assign(c,extra);return c;};

test('a run opens in pursuit with one repo van closing from behind',()=>{
 const s=quiet(),van=s.objects[0];
 assert.equal(s.mode,'pursuit');
 assert.equal(van.kind,'nephew');
 assert.ok(van.z<0);
 const gap=-van.z;
 run(s,120);
 assert.ok(-van.z<gap,'the van gains on you');
 assert.ok(van.z<0,'it stays behind until it can ram');
});

test('gas is automatic, nitro beats top speed and drains, brakes slow you down',()=>{
 const s=quiet();s.objects=[];
 run(s,600);
 assert.ok(Math.abs(s.speed-TOP)<1.5,'cruises at top speed');
 run(s,120,{nitro:true});
 assert.ok(s.speed>TOP+6&&s.speed<=NITRO_TOP+.5,'nitro pushes past it');
 assert.ok(s.nitro<.5,'and burns the tank');
 run(s,60,{brake:true});
 assert.ok(s.speed<TOP-10,'brakes bite');
 assert.ok(!s.nitroOn);
});

test('stopping with a van on your bumper fills the Busted meter and costs you',()=>{
 const s=quiet();s.bounty=700;s.speed=2;
 cop(s,{z:-2.4,x:0,speed:2});
 const debt=s.debt;
 const events=run(s,600,{brake:true});
 const busted=events.find(e=>e.kind==='busted');
 assert.ok(busted,'busted');
 assert.ok(s.busted&&s.bounty===0);
 assert.ok(busted.lost>=700);
 assert.ok(Math.abs(s.debt-(debt+busted.fine))<10,'the fine lands on your debt');
 assert.deepEqual(advance(s,1/60,{}),[],'a busted run is over');
});

test('ramming a van from behind wrecks it for its bounty',()=>{
 const s=quiet();
 const van=cop(s,{z:2.6,x:0,speed:12,role:'block'});
 let events=[];
 for(let i=0;i<8&&!van.wrecked;i++){
  van.z=2.6;van.x=s.x;van.speed=12;van.stun=0;s.speed=30;
  events=events.concat(run(s,40));
 }
 const td=events.find(e=>e.kind==='takedown');
 assert.ok(td&&van.wrecked,'wrecked');
 assert.equal(td.bounty,300);
 assert.equal(s.takedowns,1);
 assert.ok(s.bounty>=300);
});

test('out of sight long enough: evade, cool down, and the bounty pays off debt',()=>{
 const s=quiet();
 cop(s,{z:-200});
 s.bounty=1000;
 const debt=s.debt;
 const events=run(s,60*25);
 assert.deepEqual(kinds(events).filter(k=>k==='evaded'||k==='escaped'),['evaded','escaped']);
 assert.equal(s.mode,'patrol');
 assert.ok(s.debt<=debt-1000);
 assert.equal(s.bounty,0);
 assert.ok(s.banked>=1000);
});

test('a hideout only works when the crew is far enough back',()=>{
 const close=quiet();cop(close,{z:-12});
 close.objects.push({type:'cooldown',x:0,z:1,r:1.4});
 assert.ok(kinds(run(close,30)).includes('hideFail'));
 assert.equal(close.mode,'pursuit');
 const clear=quiet();cop(clear,{z:-48,speed:0});
 clear.objects.push({type:'cooldown',x:0,z:1,r:1.4});
 const ev=kinds(run(clear,30));
 assert.ok(ev.includes('hide')&&ev.includes('evaded'));
 assert.equal(clear.mode,'cooldown');
});

test('spike strips pop your tires for a while',()=>{
 const s=quiet();s.objects=[{type:'spikes',x:0,z:3,w:1.5,hit:false}];
 assert.ok(kinds(run(s,30)).includes('spiked'));
 run(s,60*6);
 assert.ok(s.speed<=BLOWN_TOP+.5,'limps along');
 assert.ok(kinds(run(s,60*12)).includes('tiresFixed'));
});

test('parked roadblock vans stop you dead; barriers just slow you',()=>{
 const s=quiet();s.objects=[{type:'blockvan',x:0,z:3,speed:0,vx:0,w:1.05,l:1.35,mass:9,yaw:.5,rb:1},{type:'roadblock',x:0,z:3,id:1,crashed:false,done:false}];
 s.speed=TOP;
 const ev=run(s,20);
 assert.ok(kinds(ev).includes('crash'));
 assert.ok(s.speed<8&&s.stun>0);
 const b=quiet();b.objects=[{type:'barrier',x:0,z:2,broken:false}];b.speed=TOP;
 assert.ok(kinds(run(b,20)).includes('barrier'));
 assert.ok(b.speed>TOP*.75);
});

test('a pursuit breaker smashed with a cop on your tail damages it',()=>{
 const s=quiet();
 const van=cop(s,{z:-4,x:0,speed:34});
 s.speed=34;
 s.objects.push({type:'breaker',kind:'stall',x:0,z:1,broken:false});
 const ev=run(s,30);
 const brk=ev.find(e=>e.kind==='break');
 assert.ok(brk&&brk.hits===1);
 assert.ok(van.hp<van.maxHp);
});

test('a bruiser charging head-on can be dodged for bounty',()=>{
 const s=quiet();s.objects=[{type:'pursuer',kind:'bruiser',w:.92,l:1.86,mass:3.4,top:30,turn:2.4,hp:240,maxHp:240,bounty:600,label:'Bruiser',
  role:'charge',oncoming:true,x:2.05,z:40,speed:-16,vx:0,stun:0,ramT:0,wrecked:false,spin:0,yaw:0,tires:0}];
 s.x=-2;
 const ev=run(s,180,{steer:-1});
 assert.ok(kinds(ev).includes('dodge'));
 assert.ok(!kinds(ev).includes('crash'));
});

test('a long hot pursuit stays bounded and sane',()=>{
 const s=newRun();s.heat=5;s.reinforce=0;s.roadblockT=0;s.bruiserT=0;
 for(let d=10;d<80;d+=10)row(s,d);
 const seen=new Set();
 for(let i=0;i<60*90&&!s.busted;i++){
  advance(s,1/60,{steer:Math.sin(i/40),nitro:i%300<60});
  const chasers=s.objects.filter(o=>o.type==='pursuer'&&!o.flies&&!o.oncoming&&!o.wrecked);
  assert.ok(chasers.length<=3,'at most three ground chasers');
  for(const o of s.objects){
   for(const k of ['x','z','speed'])if(o[k]!==undefined)assert.ok(Number.isFinite(o[k]),o.type+'.'+k);
   if(o.type==='pursuer')seen.add(o.kind);
  }
  assert.ok(Number.isFinite(s.x+s.speed+s.debt+s.bust+s.evade));
 }
 assert.ok(seen.has('nephew'));
 assert.ok(seen.has('copter')||seen.has('bruiser')||seen.has('truck'));
});


test('the track loops continuously and follows the tangent under the player',()=>{
 for(let d=0;d<LAP;d+=3){
  const p=roadProfile(d);
  assert.deepEqual(roadProfile(d+LAP),p);
  const origin=centre(p,0);
  assert.ok(Math.abs(origin.x)+Math.abs(origin.y)<1e-9);
  const close=centre(p,.01);
  assert.ok(Math.abs(close.x)+Math.abs(close.y)<1e-6);
  assert.ok(Math.abs(origin.bank)<.055);
  assert.ok(!tunnelAt(d)||!bypassAt(d));
 }
});

test('bypasses let the player pass a blocked lane, recharge once and rejoin',()=>{
 for(const [start,side] of [[48,1],[552,-1],[1032,1],[1248,1]]){
  const s=quiet();s.objects=[];s.distance=start;s.speed=30;s.nitro=0;
  s.objects.push({type:'barrier',x:2.05*side,z:36,broken:false});
  const events=[];
  for(let i=0;i<250 && s.distance<start+73;i++){
   events.push(...advance(s,1/60,{steer:s.x*side<4.8?side:0}));
   assert.ok(Math.abs(s.x)<=laneLimit(s.distance,side)+1e-5);
  }
  assert.equal(events.filter(e=>e.kind==='bypass').length,1);
  assert.ok(!kinds(events).includes('barrier'));
  assert.ok(s.nitro>=.4 && Math.abs(s.x)<=3.1);
 }
 const main=quiet();main.distance=80;main.objects=[];
 assert.ok(!kinds(run(main,24)).includes('bypass'));
});

test('tunnel roofs block helicopter tracking but nearby ground vehicles still see you',()=>{
 const s=quiet();
 s.objects=[{type:'pursuer',kind:'copter',flies:true,fuel:25,x:0,z:-6}];
 s.distance=807;run(s,30);
 assert.ok(s.evade>0);
 s.distance=914;run(s,30);assert.equal(s.evade,0);
 const ground=quiet();ground.distance=155;run(ground,30);
 assert.equal(ground.evade,0);
});
