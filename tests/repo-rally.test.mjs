import {test} from 'node:test';
import {measure} from '../repo-rally/bench.js';
import {garages,stockAt,signatures,offer,spec} from '../repo-rally/stock.js';
import {depart,driveLeg,rallyStart,routeHint,guideX,installPart,parts,goBack,heatAt,legTime,tailed,PAY,COOL,RALLY_DEBT} from '../repo-rally/rally.js';
import {loadBest,record,timeText} from '../repo-rally/records.js';
import {steerCar} from '../repo-rally/handling.js';
import {drivingCamera,views,verticalFov} from '../repo-rally/camera.js';
import assert from 'node:assert/strict';
import {nextRun,newRun,advance,row,spawnBreaker,spawnRoadblock,spawnPursuer,startChase,fairGate,zoneAt,SPEED_LIMIT,TOP,NITRO_TOP,BLOWN_TOP,WALL_HIT} from '../repo-rally/core.js';
import {DUE,STRIKES,interestOn,grip,squeeze,dread,makeHeart} from '../repo-rally/pressure.js';
import {planLine} from '../repo-rally/squad.js';
import {WARNING,lullFor,strikeFor,crewFor} from '../repo-rally/waves.js';
import {SEAL,startManhunt,inBeam,beamAim} from '../repo-rally/manhunt.js';
import {gapOf,makeGate,closingGate,deckAt,bridgeOf,JUMP,TOO_STEEP} from '../repo-rally/setpieces.js';
import {LANES,KART} from '../repo-rally/vehicles.js';
import {roadProfile,centre,bypassAt,tunnelAt,viaductAt,viaductShade,laneLimit,curvature,LAP,LIMIT,HALF,BRIDGE,toBridge,plainRoad,nextPlain,STREETS,STREET_LIMIT,GORE,streetAt,routeLine,roadBounds} from '../repo-rally/route.js';
// Bends now carry the kart wide, so a test that doesn't steer gets a driver who holds the
// middle of the road: steer against the offset and damp the sideways speed.
const keep=s=>Math.max(-1,Math.min(1,-s.x*.9-s.vx*.12));
const run=(s,frames,input={})=>Array.from({length:frames},()=>advance(s,1/60,{...input,steer:input.steer??keep(s)})).flat();
const kinds=events=>events.map(e=>e.kind);
// A quiet road: no random spawns, just what each test puts there.
// One van on your tail and the chase already on.
function quiet(){const s=newRun();s.spawns=false;startChase(s,'test').z=-9;return s;}
// No chase, no cops: just you and the road.
function free(distance=0){const s=newRun({distance});s.spawns=false;s.speed=TOP;return s;}

test('driving lens holds the same horizontal targets on desktop and wide phones',()=>{
 const s=free(),profile=roadProfile(0);
 for(const aspect of [16/9,844/390,21/9]){
  for(const [speed,boost,expected] of [[0,0,78],[34,0,87],[48,1,98]]){
   Object.assign(s,{speed,boost});
   const {fov}=drivingCamera()(s,profile,views[0],aspect,1/60,false);
   const horizontal=360/Math.PI*Math.atan(Math.tan(fov*Math.PI/360)*aspect);
   assert.ok(Math.abs(horizontal-expected)<.01);
  }
 }
 assert.ok(verticalFov(98,390/844)<82);
});

test('chase distance reacts to braking and acceleration while reduced motion stays steady',()=>{
 const s=free(),pose=drivingCamera(),p=roadProfile(0);
 const frame=(view=views[0],reduce=false)=>pose(s,p,view,16/9,1/60,reduce);
 assert.equal(frame().z,4.5);
 assert.ok(frame('Far Chase').z>6);
 assert.ok(frame('Hood').z<0);
 s.pitch=.04;
 assert.ok(frame().z>4.5);
 s.pitch=-.06;
 for(let i=0;i<30;i++)frame();
 assert.ok(frame().z<4.5);
 const steady=frame(views[0],true);
 Object.assign(s,{boost:1,speed:48,slip:.4,vx:6,roll:.08});
 for(let i=0;i<60;i++)frame(views[0],true);
 assert.deepEqual(frame(views[0],true),steady);
 assert.ok(frame().x<0);
});

test('short steering taps respond early and unwind in less than one metre',()=>{
 const s=free();
 for(let i=0;i<12;i++){steerCar(s,1/60,{},1,1,9.5);s.x+=s.vx/60;}
 assert.ok(s.x>.7);
 const release=s.x;
 for(let i=0;i<60;i++){steerCar(s,1/60,{},0,1,9.5);s.x+=s.vx/60;}
 assert.ok(s.x-release<1&&Math.abs(s.vx)<.01);
});

function driveToGate(save,miss=false,previous=null){
 const s=depart(save,previous),st=s.rally.target;
 s.spawns=false;
 for(let i=0;i<60*(st.par+30)&&!s.rally.result&&!s.won;i++){
  const t=s.distance-st.turn;
  const goal=miss||t<-70?0:t<-22?st.side*4.2:t<GORE?st.side*(t<8?LIMIT+1.6:LIMIT+3):0;
  const steer=Math.max(-1,Math.min(1,(goal-s.u)*1.1-s.vx*.12-s.corner*.1));
  driveLeg(s,1/60,{steer});
 }
 assert.ok(s.rally.result,st.hideout);
 return s;
}

test('each turn gives early lane guidance, holds through braking and leads to the gate',()=>{
 let save=rallyStart();
 for(let leg=0;leg<=5;leg++){
  const s=depart(save),target=s.rally.target;
  assert.equal(target.gate-save.from,leg?2688:732);
  if(leg){
   assert.equal(target.par,87);
   assert.equal(routeHint(s).distance,'2.6 km');
  }
  assert.equal(routeHint(s).phase,'preview');
  s.route=0;s.x=0;s.speed=NITRO_TOP;s.distance=target.turn-5.5*s.speed;
  assert.equal(routeHint(s).action,target.side<0?'Move left':'Move right');
  s.speed=10;
  assert.equal(routeHint(s).phase,'lane');
  s.distance=target.turn-40;
  assert.equal(routeHint(s).distance,'NOW');
  for(let d=target.turn-108;d<target.gate;d++){
   const [lo,hi]=roadBounds(d>=target.turn+GORE?target.id:0,d);
   const x=guideX(target,d);
   assert.ok(x>=lo&&x<=hi,target.name+' at '+d);
  }
  s.route=target.id;s.distance=target.turn+GORE;
  assert.equal(routeHint(s).phase,'gate');
  save={...save,leg:leg+1,from:target.gate};
 }
});

test('reach every hideout on its own street, stop once and loop home',()=>{
 let save=rallyStart();
 for(const id of [1,2,3,4,5,1]){
  const s=driveToGate(save);
  assert.equal(s.route,id);
  assert.equal(s.rally.result.missed,undefined);
  assert.equal(s.speed,0);
  if(save.leg)assert.ok(s.rally.result.paid>=1000);
  const before=[s.debt,s.distance,s.time];
  assert.deepEqual(driveLeg(s,1/60,{nitro:true}),[]);
  assert.deepEqual([s.debt,s.distance,s.time],before);
  save=s.rally.result.save;
  if(s.won)break;
  assert.equal(depart(save).route,id);
 }
 assert.equal(save.leg,6);
 assert.equal(save.from,LAP+732);
});

test('the extended circuit fits the payment deadlines on a clean run without nitro',()=>{
 let s=driveToGate(rallyStart());
 for(let leg=1;leg<=5;leg++){
  s=driveToGate(s.rally.result.save,false,s);
  const {time,fast,lap}=s.rally.result;
  assert.equal(s.payments,Math.ceil(leg/2));
  assert.equal(lap,leg===5);
  assert.ok(time>=75&&time<=90);
  assert.ok(fast);
  assert.equal(s.missed,0);
 }
 assert.equal(s.rally.result.save.from,732+13440);
 assert.ok(s.rally.result.lapTime>=375&&s.rally.result.lapTime<=450);
});

test('hideout prizes count toward payments and departures retain the payment clock',()=>{
 const s=driveToGate(driveToGate(rallyStart()).rally.result.save);
 assert.equal(s.banked,s.rally.result.paid);
 assert.equal(s.payments*1500+s.due.paid,s.banked);
 s.strikes=1;
 const next=depart(s.rally.result.save,s);
 assert.equal(next.strikes,1);
 assert.equal(next.banked,s.banked);
 assert.equal(next.payments,s.payments);
 assert.deepEqual(next.due,s.due);
});

test('one part per arrival, capped at level three, kept through retries',()=>{
 const s=driveToGate(rallyStart());
 assert.ok(!installPart(s,'unknown'));
 assert.ok(installPart(s,'engine'));
 assert.ok(!installPart(s,'nitro'));
 const missed=driveToGate(s.rally.result.save,true);
 assert.ok(!installPart(missed,'engine'));
 const retry=depart(missed.rally.result.save,missed);
 assert.equal(retry.parts.engine,1);
 const full=driveToGate({...rallyStart(),parts:{engine:3}});
 assert.ok(!installPart(full,'engine'));
 assert.ok(!installPart(full,'tyres'),'Cannery Loft does not sell tyres');
 assert.ok(installPart(full,'exhaust'));
});

test('every garage has its own stock, and one part nobody else sells',()=>{
 const all=Object.keys(garages).map(id=>stockAt(+id));
 assert.equal(all.length,5);
 assert.equal(new Set(all.map(a=>[...a].sort().join())).size,5);
 const count=id=>all.filter(a=>a.includes(id)).length;
 for(const {id} of signatures)assert.equal(count(id),1,id);
 for(const {id,stages} of parts){
  assert.ok(count(id)>=1,id+' is on sale somewhere');
  assert.equal(new Set(stages).size,3);
 }
 // the shop card names the stage you would get, and stops at the top one
 assert.deepEqual([offer('engine').name,offer('engine',2).name,offer('engine',3).sold],['Cold-air box','Supercharged V8',true]);
 assert.equal(new Set([...parts.flatMap(p=>[0,1,2].map(n=>offer(p.id,n).icon)),...signatures.map(p=>offer(p.id).icon)]).size,32);
 assert.ok(offer('ram',1).sold);
 for(const [,v] of spec(Object.fromEntries([...parts.map(p=>[p.id,3]),...signatures.map(p=>[p.id,1])])))assert.ok(Math.abs(v-1)<1e-9);
});

test('signature parts do what the card says',()=>{
 const pair=id=>{const a=free(0),b=free(0);b.parts={[id]:1};return [a,b];};
 // riptide: a drift refills nitro faster
 {const [a,b]=pair('riptide');for(const s of [a,b]){Object.assign(s,{speed:34,nitro:.2});run(s,60,{steer:1,drift:true});}assert.ok(b.nitro>a.nitro+.02,`${a.nitro} ${b.nitro}`);}
 // run-flats: spikes
 {const [a,b]=pair('runflat');for(const s of [a,b]){Object.assign(s,{speed:20,objects:[{type:'spikes',x:s.x,z:1,w:1.35,l:.4,hit:false}]});run(s,30,{});}
  assert.ok(a.tires>14&&b.tires>0&&b.tires<5);}
 // scrambler: speed cameras
 {const [a,b]=pair('scrambler');for(const s of [a,b]){Object.assign(s,{speed:46,nitro:1,objects:[{type:'camera',side:1,x:9,z:6,flash:0,done:false}]});run(s,30,{nitro:true});}
  assert.ok(a.callT>0&&a.bounty>0);assert.ok(!b.callT&&!b.bounty);}
 // ram bar: a rammed cruiser takes more, and you lose less speed
 {const hit=ram=>{const s=quiet(),c=s.objects.find(o=>o.type==='pursuer');s.parts=ram?{ram:1}:{};s.speed=40;
   Object.assign(c,{x:s.x,u:s.x,z:c.l+3,speed:12,hp:900,maxHp:900,stun:3});run(s,45,{steer:0});return [c.hp,s.speed];};
  const [hpA,vA]=hit(false),[hpB,vB]=hit(true);
  assert.ok(hpA<900,'hit');assert.ok(hpB<hpA,`${hpA} ${hpB}`);assert.ok(vB>vA,`${vA} ${vB}`);}
});

test('garage comparisons use repeatable drives without changing the fitted build',()=>{
 for(const {id} of parts){
  const levels=Object.freeze({});
  const base=measure(id,levels);
  assert.deepEqual(base,measure(id,levels));
  const values=[0,1,2,3].map(n=>parseFloat(measure(id,{[id]:n})[1]));
  const more=['nitro','tyres','aero'].includes(id);
  assert.ok(values.slice(1).every((v,i)=>more?v>values[i]:v<values[i]),id);
 }
 for(const {id} of signatures)assert.notDeepEqual(measure(id,{}),measure(id,{[id]:1}));
});

test('all nine garage choices change the advertised driving behaviour',()=>{
 assert.equal(parts.length,9);
 for(const {id} of parts){
  const stock=free(0),tuned=free(0);
  tuned.parts={[id]:1};
  if(['engine','gearbox'].includes(id))stock.speed=tuned.speed=7;
  if(id==='exhaust')stock.speed=tuned.speed=22;
  const input={steer:['tyres','aero','suspension'].includes(id)?.6:0,wetness:id==='aero'?1:0,
   brake:id==='brakes',nitro:['nitro','turbo'].includes(id)};
  for(const s of [stock,tuned])run(s,22,input);
  if(['engine','gearbox','exhaust','turbo'].includes(id))assert.ok(tuned.speed>stock.speed,id);
  if(id==='tyres'||id==='aero')assert.ok(tuned.x>stock.x,id);
  if(id==='suspension')assert.ok(Math.abs(tuned.roll)<Math.abs(stock.roll));
  if(id==='nitro')assert.ok(tuned.nitro>stock.nitro);
  if(id==='brakes')assert.ok(tuned.speed<stock.speed);
 }
});

test('missing the turn retries from the last hideout with its saved balance',()=>{
 const save=driveToGate(rallyStart()).rally.result.save;
 const missed=driveToGate(save,true);
 assert.equal(missed.rally.result.missed,true);
 const retry=depart(missed.rally.result.save);
 assert.equal(retry.distance,732);
 assert.equal(retry.debt,save.debt);
 assert.equal(retry.rally.target.id,2);
});
const cop=(s,extra)=>{const c=s.objects.find(o=>o.type==='pursuer');Object.assign(c,extra);return c;};

// Just short of the second hideout, on its street, with one unit behind.
function atTheDoor(mode){
 const s=depart(driveToGate(rallyStart()).rally.result.save),{target}=s.rally;
 s.spawns=false;s.route=target.id;s.distance=target.gate-3;s.x=routeLine(s.route,s.distance);s.speed=30;s.time=20;
 startChase(s,'known');cop(s,{z:-20,x:s.x,route:s.route,speed:30});
 if(mode==='cooldown')startManhunt(s,2);
 return s;
}
const oneSecond=s=>{const events=[];for(let i=0;i<60&&!s.rally.result;i++)events.push(...driveLeg(s,1/60,{}));return events;};
test('with the crew on you a hideout will not stop you: the chase runs on into the next leg',()=>{
 const s=atTheDoor('pursuit'),before=s.bounty;
 assert.ok(tailed(s));
 assert.equal(routeHint(s).action,'Drive through');
 const passed=oneSecond(s).find(e=>e.kind==='passed');
 assert.equal(passed.name,'Tidepool Pier');assert.equal(passed.next,'Cider Barn');
 assert.equal(s.rally.result,null);
 assert.equal(s.mode,'pursuit');assert.ok(s.objects.some(o=>o.type==='pursuer'),'still behind you');
 assert.equal(s.rally.target.id,3);assert.equal(s.rally.save.leg,2);
 assert.ok(s.speed>20);assert.equal(s.banked,0);
 assert.ok(s.bounty>=before+PAY.shut,'what it would have paid rides on getting away');
 assert.ok(legTime(s)<1.1,'the clock starts again for the next hideout');
 // a bust sends you back to the one you passed, not to the one you last stopped at
 const back=depart(goBack(s,1.5),s);
 assert.equal(back.distance,s.rally.save.from);assert.equal(back.rally.target.id,3);
});
test('missing an exit does not shake off a chase, and never lowers the Heat',()=>{
 const hot=depart(driveToGate(rallyStart()).rally.result.save),{target}=hot.rally;
 hot.spawns=false;hot.distance=target.turn+GORE-2;hot.speed=30;startChase(hot,'known');hot.heat=3.8;
 assert.ok(oneSecond(hot).some(e=>e.kind==='passed'));
 assert.equal(hot.rally.result,null);assert.equal(hot.mode,'pursuit');assert.ok(hot.heat>=3.8);
 const calm=depart(driveToGate(rallyStart()).rally.result.save);
 calm.spawns=false;calm.distance=target.turn+GORE-2;calm.speed=30;calm.heat=3.8;calm.time=25;
 oneSecond(calm);
 assert.ok(calm.rally.result.missed);
 const retry=depart(calm.rally.result.save,calm);
 assert.ok(retry.heat>3.7);
 assert.ok(retry.rally.save.elapsed>=25,'the time you wasted still counts towards the loop');
});
test('slip in while they search and it banks the bounty, unless they can see you do it',()=>{
 const s=atTheDoor('cooldown');
 cop(s,{z:-60,wait:0});s.bounty=700;
 assert.ok(!tailed(s));
 assert.equal(routeHint(s).signal,'search');
 const debt=s.debt;oneSecond(s);
 assert.equal(s.rally.result.bonus,700);assert.equal(s.escapes,1);
 assert.equal(debt-s.debt,s.rally.result.paid);assert.ok(s.rally.result.paid>=700+PAY.leg);
 const seen=atTheDoor('cooldown');
 cop(seen,{z:-12,x:seen.x,wait:0});
 assert.ok(tailed(seen));
 assert.equal(routeHint(seen).signal,'blocked');
 assert.ok(oneSecond(seen).some(e=>e.kind==='passed'));assert.equal(seen.banked,0);
});
test('every hideout makes the crew hungrier, and a clean stop only cools it down to that',()=>{
 assert.equal(heatAt(0),1);
 for(let leg=1;leg<12;leg++){assert.ok(heatAt(leg)>=2,'they know the kart');assert.ok(heatAt(leg+1)>=heatAt(leg));assert.ok(heatAt(leg)<=4);}
 assert.ok(heatAt(6)>=3,'closing gates by the second loop');
 assert.equal(heatAt(1,4.5),4.5);
 const s=depart(driveToGate(rallyStart()).rally.result.save);
 s.spawns=false;s.heat=4.5;s.route=2;s.distance=s.rally.target.gate-3;s.x=routeLine(2,s.distance);s.speed=20;
 oneSecond(s);
 assert.ok(Math.abs(s.rally.result.save.heat-(4.5-COOL))<.05);
 assert.equal(depart(rallyStart()).debt,RALLY_DEBT);
});
test('the run clock keeps going through stops, busts and retries',()=>{
 const s=driveToGate(rallyStart());
 const next=depart(s.rally.result.save,s);
 assert.equal(next.played,s.played);assert.ok(next.played>10);
 const free=newRun();free.played=90;free.peakHeat=4;free.heat=2;
 assert.equal(nextRun(free).played,90);assert.equal(nextRun(free).peakHeat,4);
});
test('best times are kept only when beaten, and survive odd storage',()=>{
 const kept={'repo-rally-best-v1':'{"rally":{"loop":150}}'},store={getItem:k=>kept[k]??null,setItem:(k,v)=>{kept[k]=v;}},best=loadBest(store);
 assert.deepEqual(best,{});
 assert.deepEqual(record(store,best,'rally','run',372.44),{isBest:true,before:null});
 assert.deepEqual(record(store,best,'rally','run',400),{isBest:false,before:372.44});
 assert.deepEqual(record(store,best,'rally','loop',405),{isBest:true,before:null});
 assert.deepEqual(record(store,best,'free','run',0),{isBest:false,before:null});
 assert.deepEqual(loadBest(store),{rally:{run:372.44,loop:405}});
 assert.equal(kept['repo-rally-best-v1'],'{"rally":{"loop":150}}');
 const broken={getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}};
 assert.deepEqual(loadBest(broken),{});assert.ok(record(broken,{},'free','run',60).isBest);
 assert.deepEqual(loadBest({getItem:()=>'{"rally":{"run":"fast"},"free":7}'}),{});
 assert.equal(timeText(372.44),'6:12.4');assert.equal(timeText(59.96),'1:00.0');
});

test('a run opens with nobody after you, and staying under the limit keeps it that way',()=>{
 const s=free(200);
 assert.equal(s.mode,'patrol');assert.equal(s.objects.length,0);
 assert.ok(TOP<SPEED_LIMIT&&NITRO_TOP>SPEED_LIMIT,'gas alone is legal, nitro is not');
 spawnPursuer(s,'nephew',40,{role:'parked',x:5.5,speed:0});
 s.objects.push({type:'camera',side:1,x:7.3,z:70,flash:0,done:false});
 const ev=run(s,60*4);
 assert.equal(s.mode,'patrol');assert.ok(!kinds(ev).includes('camera'));
});

test('speeding past a parked van starts the chase, and it pulls out after you',()=>{
 const s=free(200),van=spawnPursuer(s,'nephew',45,{role:'parked',x:5.5,speed:0});
 s.speed=NITRO_TOP;
 const ev=run(s,60*4,{nitro:true});
 const hit=ev.find(e=>e.kind==='spotted');
 assert.ok(hit&&hit.cause==='speeding'&&hit.o===van);
 assert.equal(s.mode,'pursuit');assert.equal(van.role,null);assert.ok(van.speed>TOP-6);
});

test('a speed camera pays bounty for the photo and sends a van; so does ramming a parked one',()=>{
 const s=free(200);s.speed=NITRO_TOP;
 s.objects.push({type:'camera',side:1,x:7.3,z:30,flash:0,done:false});
 const ev=run(s,60*3,{nitro:true}),shot=ev.find(e=>e.kind==='camera');
 assert.ok(shot&&shot.kmh>130&&shot.bounty>40);
 assert.equal(ev.find(e=>e.kind==='spotted').cause,'camera');
 const r=free(200);r.x=5.2;spawnPursuer(r,'nephew',12,{role:'parked',x:5.5,speed:0});
 assert.equal(run(r,60,{steer:.2}).find(e=>e.kind==='spotted')?.cause,'rammed');
});

test('a chase starts with one repo van closing from behind',()=>{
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

test('clipping a pursuit breaker brings it down on the crew behind, not on you',()=>{
 const s=quiet();s.speed=TOP;s.x=LIMIT-.3;
 const near=cop(s,{z:-14,x:2,speed:TOP}),ahead=spawnPursuer(s,'nephew',9,{x:-3,speed:TOP});
 const tower=spawnBreaker(s,1,1,'tower');
 // Straighten once the tower falls so a second impact with the wall
 // doesn't contaminate the speed measurement on the new straight.
 const ev=[];for(let i=0;i<70;i++){near.stun=1;near.speed=TOP;ev.push(...advance(s,1/60,{steer:tower.broken?0:.3}));}
 const brk=ev.find(e=>e.kind==='break');
 assert.ok(brk&&brk.chased&&tower.broken);
 assert.ok(near.wrecked&&tower.caught===1,'the van behind was under it');
 assert.ok(!ahead.wrecked,'a van ahead was clear');
 assert.ok(s.speed>TOP*.8,'you barely slow down');
});

test('the road is clear: nothing to dodge but traffic and the crew',()=>{
 const s=quiet();s.objects=[];
 for(let d=0;d<LAP*3;d+=10){s.distance=d;row(s,60);}
 for(const o of s.objects){
  assert.ok(['breaker','coin','camera','cooldown'].includes(o.type),o.type);
  assert.ok(Math.abs(o.x)>LANES[3]+KART.w,'off the lanes: '+o.type+' at '+o.x);
  assert.ok(o.type!=='cooldown'||o.route>0,'only the side streets keep a fixed hideout');
 }
 const breakers=s.objects.filter(o=>o.type==='breaker').length;
 assert.ok(breakers>=3*LAP/1400&&breakers<=3*LAP/550,'a few big ones, '+breakers+' in three laps');
});

test('a roadblock always leaves one clean lane, and never the one you are in',()=>{
 for(const lvl of [2,3,4,5])for(let i=0;i<60;i++){
  const s=quiet();s.objects=[];s.x=LANES[i%4];spawnRoadblock(s,lvl);
  const shut=s.objects.filter(o=>o.type!=='roadblock').map(o=>o.x);
  const open=LANES.filter(x=>!shut.includes(x));
  assert.equal(open.length,1);assert.notEqual(open[0],s.x);
  assert.equal(s.objects.some(o=>o.type==='spikes'),lvl>=4);
  assert.equal(s.objects.filter(o=>o.type==='blockvan').length,lvl>=3?2:1);
 }
});

// Three units already around the kart, told to box it in.
function boxed(){
 const s=quiet();s.objects=[];s.speed=TOP;s.heat=3;s.tactic='box';s.tacticT=60;
 const at=(x,z)=>spawnPursuer(s,'nephew',z,{x,speed:TOP});
 return {s,units:[at(0,8),at(-2.2,0),at(2.2,0),at(0,-5)]};
}
test('the crew boxes you in: front, both sides and behind, then slows you down',()=>{
 const {s,units}=boxed();
 const ev=run(s,60*5);
 assert.deepEqual(units.map(u=>u.slot).sort(),['front','left','right','tail']);
 assert.ok(kinds(ev).includes('boxin'));
 assert.ok(s.speed<TOP-8,'slowed to '+s.speed.toFixed(1));
 assert.ok(units.every(u=>!u.wrecked),'without wrecking each other');
});

test('a unit on your rear quarter goes for the PIT; steering into the slide catches it',()=>{
 const hit=steer=>{
  const s=quiet();s.heat=2.5;s.speed=TOP;s.objects=[];
  spawnPursuer(s,'nephew',-2,{x:1.8,side:1,slot:'quarter',act:'pit',actT:1.3,windup:.1,speed:TOP});
  s.slotT=s.tacticT=s.attackT=60;
  const ev=[];let spun=0,n=0;
  while(n++<240){ev.push(...advance(s,1/60,{steer:s.spinDir?steer*s.spinDir:keep(s)}));if(s.spinDir)spun++;}
  return {ev:kinds(ev),spun};
 };
 const frozen=hit(0),caught=hit(1);
 assert.ok(frozen.ev.includes('pit')&&!frozen.ev.includes('pitSaved'));
 assert.ok(caught.ev.includes('pit')&&caught.ev.includes('pitSaved'));
 assert.ok(caught.spun<frozen.spun*.7,`${caught.spun} vs ${frozen.spun} frames`);
});

test('units drive round a parked van instead of into it, and shrug off a nudge from a mate',()=>{
 const s=quiet();s.objects=[];s.speed=TOP;
 const c=spawnPursuer(s,'nephew',-20,{x:0,speed:TOP});
 s.objects.push({type:'blockvan',x:0,z:20,speed:0,vx:0,w:1.05,l:1.35,mass:9,yaw:0,rb:1});
 const line=planLine(s,c,0,1.75);
 assert.ok(Math.abs(line.x)>1.05+c.w&&!line.into,'found a way past at '+line.x.toFixed(1));
 const a=quiet();a.objects=[];a.speed=TOP;a.tactic='hunt';
 const p=spawnPursuer(a,'nephew',-9,{x:-.7,speed:TOP}),q=spawnPursuer(a,'nephew',-9.2,{x:.7,speed:TOP});
 run(a,90);
 assert.ok(p.hp>p.maxHp*.8&&q.hp>q.maxHp*.8);
});

test('an ambush waits on the shoulder, then pulls out in front of you',()=>{
 const s=quiet();s.objects=[];s.speed=TOP;s.heat=2;
 const c=spawnPursuer(s,'nephew',95,{role:'ambush',x:5.4,speed:0,side:-1});
 run(s,30);assert.equal(c.speed,0,'parked');
 run(s,60*5);
 assert.equal(c.role,null);assert.ok(Math.abs(c.speed-s.speed)<6,'up to speed at '+c.speed.toFixed(0));
 assert.ok(c.z>1,'and in front, at '+c.z.toFixed(1));
});

test('road features keep out of each other\'s way',()=>{
 for(const st of STREETS){
  assert.equal(zoneAt(st.start).id,st.zone);assert.equal(zoneAt(st.start+st.length).id,st.zone);
  for(let t=-4;t<=st.length+4;t++){
   const d=st.start+t,cut=bypassAt(d);
   assert.ok(!tunnelAt(d),st.name+' runs into a tunnel');
   assert.ok(!cut||cut.side!==st.side,st.name+' crosses a bypass');
  }
 }
 // the drivable edge never jumps, except where the wedge of barrels divides the two roads
 for(let d=0;d<LAP;d+=.5){
  const [a,b]=roadBounds(0,d),[c,e]=roadBounds(0,d+.5);
  if(streetAt(d)?.split===streetAt(d+.5)?.split)assert.ok(Math.abs(a-c)<.25&&Math.abs(b-e)<.25,'at '+d);
 }
});

// Drive with a plan: aim(t) is where to be across the road, t metres into the street.
function drive(st,aim,{from=-40,to=st.length+20,speed=TOP,setup,input={}}={}){
 const s=quiet();s.objects=[];s.distance=st.start+from;s.speed=speed;s.x=LANES[3]*st.side;
 setup?.(s);
 const ev=[];let n=0;
 while(s.distance<st.start+to&&n++<60*20&&!s.busted){
  const t=s.distance-st.start,x=aim(t,s);
  ev.push(...advance(s,1/60,{steer:Math.max(-1,Math.min(1,(x-s.x)*1.1-s.vx*.12-s.corner*.1)),...input}));
 }
 return {s,ev};
}
const takeIt=st=>(t,s)=>t<-22?st.side*LANES[3]:t<GORE?st.side*(t<8?LIMIT+1.6:LIMIT+3):s.route?routeLine(st.id,s.distance):st.side*2;

test('every side street can be taken flat out, leads behind the buildings and back again',()=>{
 for(const st of STREETS){
  let far=0,wall=0;
  const {s,ev}=drive(st,(t,s)=>{far=Math.max(far,Math.abs(s.x));wall+=s.wallHit>0?1:0;return takeIt(st)(t,s);});
  assert.equal(ev.find(e=>e.kind==='street')?.name,st.name);
  assert.ok(ev.some(e=>e.kind==='rejoin'),st.name+' rejoins');
  assert.ok(far>22&&s.route===0&&Math.abs(s.x)<=LIMIT);
  assert.ok(s.speed>TOP-8,st.name+' at '+s.speed.toFixed(0));
 }
});

test('stay in your lane and you miss the turn; dither and you meet the crash barrels',()=>{
 const st=STREETS[0];
 const past=drive(st,()=>st.side*LANES[3]);
 assert.ok(!kinds(past.ev).some(k=>k==='street'||k==='barrels'));
 const split=drive(st,()=>st.side*(LIMIT+.2),{setup:s=>{s.x=st.side*(LIMIT+.2);s.distance=st.start+GORE-6;}});
 assert.ok(kinds(split.ev).includes('barrels'));
});

test('one unit follows you in, while another races round to wait where the street comes out',()=>{
 for(const st of STREETS){
  let ahead=0;const crew=[];
  const {s}=drive(st,(t,s)=>{for(const c of crew)if(c.apart&&!c.route)ahead=Math.max(ahead,c.z);return takeIt(st)(t,s);},{to:st.length-GORE-22,setup:s=>{
   s.tactic='hunt';s.tacticT=s.attackT=99;
   crew.push(spawnPursuer(s,'nephew',-9,{x:s.x,speed:TOP}),spawnPursuer(s,'nephew',3,{x:0,speed:TOP}));}});
  assert.equal(s.route,st.id);
  const inside=crew.filter(c=>c.route===st.id),outside=crew.filter(c=>c.apart);
  assert.ok(inside.length===1&&!inside[0].apart&&inside[0].z<0,st.name+': one behind you');
  assert.ok(outside.length===1&&ahead>6,st.name+': one cutting you off, '+ahead.toFixed(0)+' m ahead');
 }
});

test('slip into a side street unseen and the hideout inside it loses them',()=>{
 const st=STREETS[2];
 const {s,ev}=drive(st,takeIt(st),{to:st.length,setup:s=>{
  spawnPursuer(s,'nephew',-47,{x:0,speed:TOP,top:TOP-4});     // too far back to see you turn off
  s.objects.push({type:'cooldown',x:routeLine(st.id,st.start+st.length/2),z:st.length/2+40,r:1.6,route:st.id});}});
 assert.ok(kinds(ev).includes('hide')&&kinds(ev).includes('evaded'));
 assert.equal(s.mode,'cooldown');
});

test('while they search, a sweeping cruiser finds you in its own lane but not two lanes over',()=>{
 const sweep=x=>{
  const s=quiet();s.objects=[];s.heat=2;s.speed=TOP;s.x=x;startManhunt(s,2);s.cordon.left=60;s.cordon.at+=2000;
  spawnPursuer(s,'nephew',-30,{role:'search',x:LANES[3],lane:LANES[3],speed:TOP+8});
  const ev=[];for(let i=0;i<60*8;i++)ev.push(...advance(s,1/60,{steer:Math.max(-1,Math.min(1,(x-s.x)*.9-s.vx*.12-s.corner*.1))}));
  return kinds(ev).includes('spotted');
 };
 assert.ok(sweep(LANES[3]));
 assert.ok(!sweep(LANES[1]));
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
 const s=newRun();startChase(s,'test');s.heat=5;s.reinforce=0;s.roadblockT=0;s.bruiserT=0;
 for(let d=10;d<80;d+=10)row(s,d);
 const seen=new Set();
 for(let i=0;i<60*90&&!s.busted;i++){
  advance(s,1/60,{steer:Math.sin(i/40),nitro:i%300<60});
  const chasers=s.objects.filter(o=>o.type==='pursuer'&&!o.flies&&!o.oncoming&&!o.wrecked);
  assert.ok(chasers.length<=5,'a crew of four, plus one sweeping: '+chasers.length);
  for(const o of s.objects){
   for(const k of ['x','z','speed'])if(o[k]!==undefined)assert.ok(Number.isFinite(o[k]),o.type+'.'+k);
   if(o.type==='pursuer')seen.add(o.kind);
  }
  assert.ok(Number.isFinite(s.x+s.speed+s.debt+s.bust+s.evade));
 }
 assert.ok(seen.has('nephew'));
 assert.ok(seen.has('copter')||seen.has('bruiser')||seen.has('truck'));
});


test('garage instructions recover immediately when an exit becomes safe',()=>{
 const s=depart(rallyStart());
 s.distance=s.rally.target.turn-25;
 for(const [mode,signal,action] of [['patrol','safe','Exit left'],['pursuit','blocked','Keep going'],['cooldown','search','Exit left'],['patrol','safe','Exit left']]){
  s.mode=mode;
  const hint=routeHint(s);
  assert.equal(hint.signal,signal);
  assert.equal(hint.action,action);
  assert.equal(hint.distance,signal==='blocked'?'':'NOW');
 }
});

test('district landmarks and steering share the same centre line across the seam',()=>{
 assert.ok(tunnelAt(5760));
 assert.ok(curvature(9072)>.007&&curvature(9162)<-.007);
 assert.ok(Math.abs(curvature(3122))<.004);
 for(let d=11580;d<=11860;d++)assert.equal(curvature(d),0);
 for(let d=0;d<LAP;d+=7){
  const p=roadProfile(d);
  assert.ok(Math.abs(centre(p,1).x+centre(p,-1).x-curvature(d))<.00002);
  assert.ok(Math.abs(centre(p,24).bank-roadProfile(d+24).bank)<1e-8);
 }
 for(const ahead of [-48,40,132]){
  const a=centre(roadProfile(LAP-.001),ahead),b=centre(roadProfile(0),ahead);
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<.002);
 }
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
 for(const [start,side] of [[48,1],[3912,1],[5568,-1],[10536,-1],[11088,1],[LAP+48,1]]){
  const s=quiet();s.objects=[];s.distance=start;s.x=side*LANES[3];s.speed=30;s.nitro=0;
  s.objects.push({type:'barrier',x:LANES[3]*side,z:36,broken:false});
  const events=[];
  for(let i=0;i<250 && s.distance<start+73;i++){
   events.push(...advance(s,1/60,{steer:s.x*side<LIMIT+1.7?side:0}));
   assert.ok(Math.abs(s.x)<=laneLimit(s.distance,side)+1e-5);
  }
  assert.equal(events.filter(e=>e.kind==='bypass').length,1);
  assert.ok(!kinds(events).includes('barrier'));
  assert.ok(s.nitro>=.4 && Math.abs(s.x)<=LIMIT);
 }
 const main=quiet();main.distance=80;main.objects=[];
 assert.ok(!kinds(run(main,24)).includes('bypass'));
});

test('crossings repeat each lap, shade gradually and leave the turn-offs clear',()=>{
 for(const mid of [36,204,1620,3612,4764,6852,8580,10284,11244,12588]){
  for(const d of [mid-LAP,mid,mid+LAP]){
   assert.ok(viaductAt(d));
   assert.equal(viaductShade(d),1);
   for(const side of [-1,1]){
    assert.equal(viaductShade(d+side*3),.5);
    assert.equal(viaductShade(d+side*4),0);
    assert.ok(!viaductAt(d+side*5));
   }
  }
  assert.ok(Math.abs(toBridge(mid))>BRIDGE.leaf+4&&!streetAt(mid)&&!bypassAt(mid)&&!tunnelAt(mid));
 }
});

test('tunnel roofs block helicopter tracking but nearby ground vehicles still see you',()=>{
 const s=quiet();
 s.objects=[{type:'pursuer',kind:'copter',flies:true,fuel:25,x:0,z:-6}];
 s.distance=8463;run(s,30);
 assert.ok(s.evade>0);
 s.distance=8580;run(s,3);assert.ok(s.evade>0);
 s.distance=8600;run(s,30);assert.equal(s.evade,0);
 const ground=quiet();ground.distance=155;run(ground,30);
 assert.equal(ground.evade,0);
});

// The tightest bend on the loop, where the road turns toward +x (so it carries you toward -x).
const apex=()=>{let best=0;for(let d=60;d<LAP;d++)if(curvature(d)>curvature(best)+1e-9&&![-60,0,60,140].some(k=>streetAt(d+k,45)))best=d;return best;};

test('bends carry a hands-off kart into the barrier; steering holds the line',()=>{
 const d=apex()-60;
 const loose=quiet();loose.objects=[];loose.distance=d;loose.speed=TOP;
 const ev=[];for(let i=0;i<60*4;i++)ev.push(...advance(loose,1/60,{steer:0}));
 assert.ok(loose.x<-LIMIT+.2,'pushed to the outside of the bend');
 const held=quiet();held.objects=[];held.distance=d;held.speed=TOP;
 for(let i=0;i<60*4;i++){advance(held,1/60,{steer:keep(held)});assert.ok(Math.abs(held.x)<1.2,'steering holds the middle');}
 assert.ok(held.speed>loose.speed+3,'the wall cost the hands-off kart speed');
});

test('on nitro the tightest bend beats full steering; a drift at full lock holds it',()=>{
 const d=apex()-35;
 const grip=quiet();grip.objects=[];grip.distance=d;grip.speed=NITRO_TOP;grip.nitro=1;
 const slide=quiet();slide.objects=[];slide.distance=d;slide.speed=NITRO_TOP;slide.nitro=1;
 let gripCarry=0,slideCarry=0;
 for(let i=0;i<60*1.5;i++){
  advance(grip,1/60,{steer:1,nitro:true});
  advance(slide,1/60,{steer:1,drift:true,nitro:true});
  gripCarry=Math.min(gripCarry,grip.x);slideCarry=Math.min(slideCarry,slide.x);
 }
 assert.ok(slide.drift===1&&slide.slide>.9,'drifting');
 assert.ok(gripCarry<-1,'full steering alone still ran wide');
 assert.ok(slideCarry>-.5,'the drift held the line');
});

test('a clean drift refills nitro and pays bounty when you straighten out',()=>{
 const s=quiet();s.objects=[];s.distance=apex()-30;s.speed=TOP;s.nitro=.2;s.mode='pursuit';
 const before=s.bounty;
 const ev=[];
 for(let i=0;i<60*1.6;i++)ev.push(...advance(s,1/60,{steer:.7,drift:i<20}));
 assert.ok(s.drift===1,'still sliding while the wheel stays turned in');
 assert.ok(s.nitro>.2+.05,'the slide refilled nitro');
 for(let i=0;i<40;i++)ev.push(...advance(s,1/60,{steer:0}));
 const drift=ev.find(e=>e.kind==='drift');
 assert.ok(drift&&drift.time>1,'drift paid out');
 assert.ok(s.drift===0&&s.bounty>=before+drift.bounty);
});

test('slamming a barrier costs speed and kills the drift without paying it',()=>{
 const s=quiet();s.objects=[];s.distance=apex();s.speed=TOP;s.x=LIMIT-.7;s.vx=WALL_HIT+4;
 s.drift=1;s.driftT=2;s.slide=1;
 const ev=run(s,20,{steer:1});
 const wall=ev.find(e=>e.kind==='wall');
 assert.ok(wall&&wall.impact>WALL_HIT);
 assert.ok(s.speed<TOP-8,'lost speed');
 assert.ok(s.drift===0&&!ev.some(e=>e.kind==='drift'),'no drift bonus');
 const graze=quiet();graze.objects=[];graze.distance=300;graze.speed=TOP;graze.x=LIMIT-.1;graze.vx=1;
 assert.ok(!run(graze,10,{steer:.2}).some(e=>e.kind==='wall'),'a light touch just grinds');
});

// ---------------------------------------------------------------- urgency: the payment and the squeeze
const crowd=(s,...spots)=>{s.objects=spots.map(([slot,x,z])=>({type:'pursuer',kind:'nephew',w:.77,l:2.03,mass:1.6,top:41,turn:6.6,hp:120,maxHp:120,bounty:300,role:null,slot,act:null,actT:0,windup:0,route:0,u:0,side:1,x,z,vx:0,stun:0,wrecked:false,spin:0,yaw:0,tires:0,speed:s.speed}));return s.objects;};

test('the payment clock runs while you cruise, warns you, then costs interest, Heat and a chase',()=>{
 const s=free();const debt=s.debt,first=s.due.amount;
 let ev=run(s,60*10);
 assert.ok(Math.abs(s.due.left-(DUE.time-10))<.1);
 assert.equal(s.debt,debt,'cruising no longer pays anything off');
 s.due.left=61;ev=run(s,60*62);
 assert.deepEqual(ev.filter(e=>e.kind==='dueSoon').map(e=>e.left),[60,30,10]);
 const late=ev.find(e=>e.kind==='overdue');
 assert.equal(late.interest,interestOn(debt));
 assert.ok(s.debt>debt&&s.missed===1&&s.heat>=2);
 assert.equal(s.mode,'pursuit','they come to collect');
 assert.equal(s.due.amount,first,'the same payment is due again');
});

test('bounty pays only once you escape; paying in time clears a strike and starts a bigger one',()=>{
 const s=quiet();s.objects=[];s.bounty=1700;s.nitro=.1;s.strikes=1;s.due.left=100;
 let ev=run(s,1);
 assert.ok(kinds(ev).includes('dueReady')&&s.nitro>.9,'enough in hand: a full tank to get away with it');
 assert.equal(s.due.paid,0);
 ev=run(s,60*20);
 const paid=ev.find(e=>e.kind==='paid');
 assert.ok(paid&&paid.cleared&&paid.left>70);
 assert.equal(s.strikes,0);assert.equal(s.payments,1);
 assert.equal(s.due.amount,DUE.first+DUE.step);assert.equal(s.due.paid,0,'the extra came off the debt, not the next payment');
 assert.ok(s.due.left>DUE.time-DUE.faster-20);
});

test('part of a payment counts towards it, even if you miss the deadline',()=>{
 const s=quiet();s.objects=[];s.bounty=600;s.due.left=90;run(s,60*20);
 assert.ok(s.due.paid>=600&&s.due.paid<s.due.amount);
 const paid=s.due.paid;s.due.left=.01;run(s,2);
 assert.equal(s.due.paid,paid);
});

test('a crowd drags you down at full speed, one car alone does not, and Heat makes it worse',()=>{
 const rate=(heat,...spots)=>{const s=quiet();s.speed=30;s.heat=heat;return grip(s,crowd(s,...spots),Math.floor(heat)).rate;};
 const left=['left',-1.7,0],right=['right',1.7,0],front=['front',0,4.6];
 assert.equal(rate(5,left),0);
 assert.ok(rate(1,left,right)<.05,'gentle to begin with');
 assert.ok(rate(3,left,right)>rate(1,left,right)*2);
 assert.ok(rate(3,left,right,front)>rate(3,left,right));
 for(let h=1;h<=5;h++)assert.ok(1/rate(h,left,right,front)>4,'always time to react');
});

test('the crew counts down, and breaking out late pays',()=>{
 const s=quiet();s.heat=4;s.speed=30;const ev=[];
 const cops=crowd(s,['left',-1.7,0],['right',1.7,0],['front',0,4.6]);
 while(s.bust<.85&&ev.length<50)squeeze(s,cops,1/60,4,ev);
 assert.deepEqual(ev.map(e=>[e.kind,e.n]),[['count',3],['count',2],['count',1]]);
 assert.ok(dread(s,'play')>.9);
 const had=s.bounty;for(let i=0;i<120;i++)squeeze(s,[],1/60,4,ev);
 assert.equal(ev.at(-1).kind,'closeCall');assert.equal(s.bounty,had+ev.at(-1).bounty);
 assert.equal(dread(s,'play'),0);
 for(let i=0;i<120;i++)squeeze(s,[],1/60,4,ev);
 assert.equal(ev.filter(e=>e.kind==='closeCall').length,1,'only once');
});

test('busts are strikes: the clock, debt and most of the Heat carry over, and the third ends the run',()=>{
 let s=newRun();
 for(let n=1;n<=STRIKES;n++){
  s.spawns=false;s.mode='pursuit';s.heat=4;s.due.left=100-n;s.bust=.99;s.speed=2;crowd(s,['left',-1.7,0]);
  const e=run(s,30).find(e=>e.kind==='busted');
  assert.equal(e.strikes,n);assert.equal(e.impounded,n===STRIKES);
  if(n===STRIKES)break;
  const next=nextRun(s);
  assert.equal(next.debt,s.debt);assert.equal(next.due.left,s.due.left);assert.equal(next.strikes,n);
  assert.ok(next.heat>1&&next.heat<s.heat);
  s=next;
 }
 assert.ok(s.impounded);
});

test('the heart starts slow and hurries as they close in',()=>{
 const beats=fear=>{const tick=makeHeart();let n=0;for(let i=0;i<60*30;i++)if(tick(1/60,fear).beat)n++;return n*2;};
 assert.equal(beats(0),0);
 assert.ok(beats(.2)>85&&beats(.2)<110);assert.ok(beats(1)>135&&beats(1)<160);
});

test('a turn starts at the nose and countersteering catches the tail',()=>{
 const s=free(30);
 advance(s,1/60,{steer:1});
 assert.ok(s.heading>Math.atan2(s.vx,s.speed)&&s.vx>0);
 run(s,14,{steer:1,drift:true});
 const hold=structuredClone(s);
 run(s,8,{steer:-1,drift:true});
 run(hold,8,{steer:1,drift:true});
 assert.ok(s.slip>0&&s.slip<hold.slip*.8&&s.wheel<0);
 assert.ok(Number.isFinite(s.roll)&&Math.abs(s.roll)>0);
});

test('brake pressure builds, the nose dips and rain increases stopping distance',()=>{
 const stop=wetness=>{
  const s=free();s.speed=30;
  run(s,1,{steer:0,brake:true,wetness});
  assert.ok(s.brakePressure>0&&s.brakePressure<1&&s.pitch<0);
  run(s,120,{steer:0,brake:true,wetness});
  assert.equal(s.speed,0);
  return s.distance;
 };
 assert.ok(stop(1)>stop(0)*1.2);
 const s=free();run(s,30,{throttle:0});
 assert.ok(s.speed<TOP&&s.throttle<.1);
 run(s,30);assert.ok(s.throttle>.9);
});

test('assist reduces outward motion without steering for the player',()=>{
 const a=free(apex()),b=free(apex());
 run(a,24,{assist:true,steer:0});run(b,24,{steer:0});
 assert.ok(a.x<0&&Math.abs(a.x)<Math.abs(b.x)*.7);
});

test('passing lanes rejoin, repeat each lap and stay clear of the shoulders',()=>{
 for(const [start,end,both] of [[24,144,false],[1344,1488,true],[3648,3744,false],[4704,4896,true],[6288,6360,true],[7200,7248,false],[9312,9408,true],[11184,11232,true],[12672,12864,true]]){
  const mid=(start+end)/2;
  assert.equal(laneLimit(start,-1),LIMIT);
  assert.equal(laneLimit(end,-1),LIMIT);
  for(const d of [mid,LAP+mid]){
   const [lo,hi]=roadBounds(0,d);
   assert.ok(lo<-LIMIT-3&&(!both||hi>LIMIT+3));
   const s=free(d);s.x=-7.5;
   run(s,6,{steer:0});assert.equal(s.scrape,0);
   assert.ok(s.x<-LIMIT);
  }
 }
});

test('Dock 07 shelters only the left lane from rain and aerial tracking',()=>{
 for(const x of [-7.5,0]){
  const s=quiet();s.distance=65;s.x=x;
  s.objects=[{type:'pursuer',kind:'copter',flies:true,fuel:25,x:0,z:-6}];
  run(s,10,{steer:0,wetness:1});
  assert.equal(s.evade>0,x<0);
  assert.equal(s.wetness,x<0 ? .08 : 1);
 }
});

// ---------------------------------------------------------------- urgency: waves, the manhunt, things that shut
test('the crew comes in waves: hit, fall back, radio warning, harder hit',()=>{
 const s=newRun();startChase(s,'test');s.heat=2;s.roadblockT=s.trafficT=s.copterT=1e9;s.nextBreaker=s.nextPost=s.nextCool=1e9;
 const seen=[];let calmGap=0,calmT=0,n=0;
 while(s.wave.n<3&&n++<60*90){
  s.bust=0;s.distance=960+n*0;                                   // hold it on one plain stretch
  for(const e of advance(s,1/60,{steer:keep(s)}))if(e.kind.startsWith('wave'))seen.push(e);
  if(s.mode!=='pursuit')break;
  if(s.calm&&s.wave.phase==='lull'&&s.wave.t<3){const near=Math.min(...s.objects.filter(o=>o.type==='pursuer'&&!o.wrecked&&!o.role).map(o=>Math.abs(o.z)));calmGap+=near;calmT++;}
 }
 assert.deepEqual(seen.slice(0,4).map(e=>e.kind),['waveOver','waveWarn','waveHit','waveOver']);
 assert.equal(seen[1].n,2);assert.ok(seen[1].label&&seen[0].bounty>0);
 assert.ok(calmGap/calmT>8,'they give you room between waves: '+(calmGap/calmT).toFixed(1)+' m');
 for(let h=1;h<5;h++){assert.ok(lullFor(h+1)<lullFor(h)&&strikeFor(h+1)>strikeFor(h));assert.ok(crewFor(h+1).length>=crewFor(h).length);}
 assert.ok(crewFor(1,3).length>crewFor(1,1).length,'later waves bring more');
});

test('wreck the whole wave and the next one takes longer to come and pays double',()=>{
 const over=wrecked=>{const s=quiet();s.objects=[];s.wave.send=0;s.wave.wrecked=wrecked?1:0;s.wave.t=wrecked?9:.01;s.heat=2;
  const e=run(s,2).find(e=>e.kind==='waveOver');return [e.bounty,s.wave.t];};
 const [some,wait]=over(false),[all,longer]=over(true);
 assert.equal(all,some*2);assert.ok(longer>wait+3);
});

test('lose them and they search: get past the cordon in time and you are out',()=>{
 for(const lvl of [1,3]){
  const s=quiet();s.objects=[];s.heat=lvl+.1;s.bounty=500;startManhunt(s,lvl);
  const need=(s.cordon.at-s.distance)/s.cordon.left;
  assert.ok(need<TOP,'gas alone can make it at Heat '+lvl+': '+need.toFixed(0)+' m/s');
  const ev=run(s,60*24);
  const out=ev.find(e=>e.kind==='escaped');
  assert.ok(out&&out.bounty>=500&&s.mode==='patrol');
 }
 assert.ok(SEAL[5][0]/SEAL[5][1]>TOP,'not at Heat 5');
});

test('dawdle and the cordon seals: the chase is back on, bounty and wave intact',()=>{
 const s=quiet();s.objects=[];s.bounty=500;s.wave.n=3;startManhunt(s,1);
 const ev=[];let n=0;while(s.mode==='cooldown'&&n++<60*45)ev.push(...advance(s,1/60,{steer:keep(s),brake:true}));
 const hit=ev.find(e=>e.kind==='spotted');
 assert.equal(hit?.cause,'sealed');assert.equal(s.mode,'pursuit');
 assert.ok(s.bounty>=500&&s.wave.n===3&&!s.cordon);
});

test('the searchlight finds you if you sit in it, and the glow warns you first',()=>{
 const s=quiet();s.objects=[];s.heat=2;s.x=0;startManhunt(s,2);
 const c=spawnPursuer(s,'nephew',-14,{role:'search',x:0,lane:0,speed:s.speed,phase:-s.time*1.5});c.u=0;s.u=0;
 assert.ok(inBeam(s,c)&&Math.abs(beamAim(s,c))<.2);
 let warned=0,ev=[];
 for(let i=0;i<120&&s.mode==='cooldown';i++){c.z=-14;c.x=s.x;ev.push(...advance(s,1/60,{steer:keep(s)}));if(s.mode==='cooldown')warned=Math.max(warned,dread(s,'play'));}
 assert.equal(ev.find(e=>e.kind==='spotted')?.cause,'found');
 assert.ok(warned>.5,'the screen reacts before they are sure');
});

test('a closing gate: early is wide, late is a squeeze that pays more, too late is a crash',()=>{
 const at=(left,x=0)=>{const s=quiet();s.objects=[];s.x=x;s.speed=TOP;const g=makeGate(3,left,5,'chase');s.objects.push(g);const ev=run(s,20);return {g,s,ev};};
 const wide=at(4),tight=at(1.45),late=at(.3);
 assert.ok(!wide.ev.find(e=>e.kind==='gateThrough').tight);
 assert.ok(tight.ev.find(e=>e.kind==='gateThrough').tight);
 assert.ok(late.ev.some(e=>e.kind==='gateSmash')&&late.s.speed<TOP*.8);
 const s=quiet();s.objects=[];s.speed=NITRO_TOP;s.distance=Array.from({length:LAP/4},(_,i)=>i*4).find(d=>d>960&&fairGate(d));const g=closingGate(s,140,5);
 let n=0;while(!g.passed&&n++<600)advance(s,1/60,{steer:Math.max(-1,Math.min(1,keep(s)-s.corner/9.5)),nitro:s.speed<41});
 assert.equal(g.passed,'gate','some nitro makes the hardest one');
});

test('gates only go where they can shut the whole road, and there is always a spot soon',()=>{
 for(let d=0;d<LAP;d+=2){
  const at=nextPlain(d,12);
  assert.ok(plainRoad(at,12)&&at-d<=360,'from '+d+' the next spot is '+(at-d)+' m on');
 }
 assert.ok(!plainRoad(BRIDGE.at)&&!streetAt(BRIDGE.at,20)&&!tunnelAt(BRIDGE.at)&&!bypassAt(BRIDGE.at));
 assert.equal(toBridge(BRIDGE.at-100),100);assert.equal(toBridge(BRIDGE.at+LAP-7),7);
});

// Drive at the bridge from 240 m out with a unit on the bumper.
function bridgeRun(speed,heat=2.5,input={}){
 const s=quiet();s.objects=[];s.heat=heat;s.wave.t=99;s.distance=BRIDGE.at-240;s.speed=speed;
 const c=spawnPursuer(s,'nephew',-14,{x:0,speed});s.attackT=s.tacticT=1e9;
 const ev=[];let high=0,n=0;
 while(s.distance<BRIDGE.at+70&&n++<60*30&&!s.busted){
  if(speed<TOP)s.speed=Math.min(s.speed,speed);
  s.bust=0;ev.push(...advance(s,1/60,{steer:keep(s),...input}));high=Math.max(high,s.y);
 }
 return {s,c,ev,high,secs:n/60};
}
test('the bridge goes up when they are chasing you; get there in time and you jump it',()=>{
 const {s,ev,high}=bridgeRun(TOP);
 assert.ok(kinds(ev).includes('bridgeUp'));
 const jump=ev.find(e=>e.kind==='jump');
 assert.ok(jump&&jump.bounty===250&&high>1.5&&high<9,'flew '+high.toFixed(1)+' m up');
 assert.ok(kinds(ev).includes('landed')&&s.y===0&&!s.air&&s.speed>TOP-8);
 assert.ok(!kinds(ev).includes('bridgeShut'));
 // nobody after you, or low Heat: it stays down
 assert.ok(!kinds(bridgeRun(TOP,1.5).ev).includes('bridgeUp'));
});

test('too slow and the bridge stops you, then lets you go; anyone behind you is stuck too',()=>{
 const {s,ev,secs}=bridgeRun(20);
 assert.ok(kinds(ev).includes('bridgeShut')&&!kinds(ev).includes('jump'));
 assert.ok(s.distance>=BRIDGE.at+70,'and it comes down again, '+secs.toFixed(0)+' s in all');
 // a unit well back meets a raised leaf after you have flown it
 const q=quiet();q.objects=[];q.heat=2.5;q.wave.t=99;q.distance=BRIDGE.at-240;q.speed=TOP;q.attackT=q.tacticT=1e9;
 const c=spawnPursuer(q,'nephew',-42,{x:0,speed:TOP,top:TOP-4});const seen=[];
 for(let i=0;i<60*12;i++)seen.push(...advance(q,1/60,{steer:keep(q)}));
 assert.ok(kinds(seen).includes('jump')&&kinds(seen).includes('bridgeCut')&&c.held);
});

test('the deck is flat when shut, meets in the middle, and opens a gap as it lifts',()=>{
 const shut={lift:0},up={lift:JUMP},wall={lift:TOO_STEEP+.2};
 for(let p=-14;p<=14;p++)assert.equal(deckAt(shut,p),0);
 assert.equal(deckAt(up,-13),0);assert.ok(deckAt(up,-6)>1.5&&deckAt(up,-1)>deckAt(up,-6)&&deckAt(up,0)===null);
 assert.ok(Math.abs(deckAt(up,-5)-deckAt(up,5))<1e-9&&deckAt(wall,-2)===null);
});

test('a full tank in a lull gets you out of sight; the same run into a wave does not',()=>{
 const flee=calm=>{
  const s=quiet();s.objects=[];s.heat=2.2;s.speed=TOP;s.distance=960;s.nitro=1;s.wave.t=99;s.wave.phase=calm?'lull':'strike';s.calm=calm;s.attackT=99;
  spawnPursuer(s,'nephew',calm?-12:-5,{x:0,speed:TOP});spawnPursuer(s,'nephew',calm?-17:-6,{x:2.4,speed:TOP});
  const ev=[];let n=0,wide=0;while(n++<60*11&&s.mode==='pursuit'){s.bust=0;ev.push(...advance(s,1/60,{steer:Math.max(-1,Math.min(1,keep(s)-s.corner/9.5)),nitro:true}));}
  return kinds(ev).includes('evaded');
 };
 assert.ok(flee(true));assert.ok(!flee(false));
});

test('a hedge ends the search there and then, unless a light is on you or someone is right behind',()=>{
 const hide=(copZ)=>{
  const s=quiet();s.objects=[];s.heat=2;s.bounty=640;s.speed=TOP;s.x=3.4;startManhunt(s,2);
  if(copZ!==null){const c=spawnPursuer(s,'nephew',copZ,{role:'search',x:-4.2,lane:-4.2,speed:s.speed});c.wait=0;}
  s.objects.push({type:'cooldown',x:3.4,z:6,r:1.4,route:0});
  const ev=[];for(let i=0;i<40&&s.mode==='cooldown';i++)ev.push(...advance(s,1/60,{steer:Math.max(-1,Math.min(1,(3.4-s.x)*.9-s.vx*.12))}));
  return {s,ev};
 };
 const clear=hide(null),out=clear.ev.find(e=>e.kind==='escaped');
 assert.equal(out?.how,'hidden');assert.ok(out.bounty>=640);
 assert.ok(clear.s.mode==='patrol'&&!clear.s.cordon&&!clear.s.hidden&&clear.s.bounty===0);
 const near=hide(-9);
 assert.ok(kinds(near.ev).includes('hideFail')&&near.s.mode!=='patrol');
});

// ---- the coats painted by tools/build_chars.py and grown by gfx/fur.js
const {readFile}=await import('node:fs/promises');
const LONGEST=.2;
// Every point of one material in a character file: where it is, its colour and how long the coat is there.
async function coat(name,material){
 const b=await readFile(new URL(`../repo-rally/assets/chars/${name}.glb`,import.meta.url));
 const size=b.readUInt32LE(12),file=JSON.parse(b.subarray(20,20+size)),bin=20+size+8,points=[];
 const read=(index,width)=>{
  const a=file.accessors[index],view=file.bufferViews[a.bufferView],[bytes,get,top]={5126:[4,'readFloatLE',1],5123:[2,'readUInt16LE',65535],5121:[1,'readUInt8',255]}[a.componentType];
  const n={VEC2:2,VEC3:3,VEC4:4}[a.type],at=bin+(view.byteOffset||0)+(a.byteOffset||0),step=view.byteStride||n*bytes;
  return Array.from({length:a.count},(_,i)=>Array.from({length:width},(_,k)=>b[get](at+i*step+k*bytes)/top));
 };
 for(const node of file.nodes)for(const p of file.meshes[node.mesh]?.primitives||[]){
  if(file.materials[p.material].name!==material)continue;
  const at=read(p.attributes.POSITION,3),uv=read(p.attributes.TEXCOORD_0,2),colour=p.attributes.COLOR_0===undefined?[]:read(p.attributes.COLOR_0,3);
  at.forEach((xyz,i)=>points.push({part:node.name,xyz,long:uv[i][0]*LONGEST,colour:colour[i]}));
 }
 return {points,file};
}
const longest=points=>Math.max(...points.map(p=>p.long));
const around=(points,spot,r)=>points.filter(p=>Math.hypot(...p.xyz.map((v,k)=>v-spot[k]))<r);

test('the fox has a bushy tail and cheeks, short hair on its muzzle and none in its eyes',async()=>{
 const {points}=await coat('fox','Fur'),part=name=>points.filter(p=>p.part===name),head=part('Head');
 assert.ok(longest(part('Tail'))>.12);
 const cheeks=longest(head.filter(p=>Math.abs(p.xyz[0])>.3&&p.xyz[1]<0)),muzzle=longest(head.filter(p=>p.xyz[2]<-.3));
 assert.ok(cheeks>.08,'ruff '+cheeks);assert.ok(muzzle<.03,'muzzle '+muzzle);
 const eye=(await coat('fox','EyeBlack')).points.filter(p=>p.xyz[0]>0).map(p=>p.xyz);
 const middle=[0,1,2].map(k=>eye.reduce((sum,p)=>sum+p[k],0)/eye.length);
 assert.ok(longest(around(head,middle,.045))<.005,'nothing grows over the eyes');
 // sleeves are cloth: only the paws are furry
 const sleeves=part('FoxBody').filter(p=>p.xyz[2]>.1);
 assert.ok(sleeves.length>500);assert.equal(longest(sleeves),0);assert.ok(longest(part('FoxBody'))>.005);
});
test('the crew wear their coats under the cap, in the cruisers as well',async()=>{
 for(const [name,material] of [['raccoon','Fur'],['raccoon_lite','Lite']]){
  const {points,file}=await coat(name,material);
  assert.ok(longest(points)>.06,name);
  assert.ok(longest(points.filter(p=>p.xyz[1]>.19&&Math.abs(p.xyz[0])<.08))<.005,'nothing pokes through the cap');
  assert.ok(file.materials.some(m=>m.name==='Cap'),'the cap can be given its crew\'s colour');
  // a grey coat, a dark mask and white brows: the light copy once lost all three
  const shades=points.map(p=>p.colour[0]);
  assert.ok(shades.filter(c=>c>.02&&c<.05).length>20,name+' has a mask');
  if(material==='Lite')assert.ok(shades.filter(c=>c<.015).length>20,'and black eyes');
  assert.ok(shades.filter(c=>c>.7).length>20&&shades.filter(c=>c>.2&&c<.4).length>200,name+' is grey');
 }
});
