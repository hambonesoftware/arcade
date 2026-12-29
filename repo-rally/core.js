import {steerCar,settleBody} from './handling.js';
import {LAP,bypassAt, underDeck, passingWidth, tunnelAt, viaductAt, curvature, CHUNK, LIMIT, HALF, STREET_LIMIT, streetAt, routeLine, routeSlope,
 routeCurve, roadBounds, chooseRoute, apart, plainRoad, toBridge, BRIDGE} from './route.js';
import {KART, COPS, TRAFFIC, LANES} from './vehicles.js';
import {runSquad, driveUnit} from './squad.js';
import {STRIKES, newDue, runDue, payIn, squeeze, letGo} from './pressure.js';
import {crewFor, newWave, restful, runWave} from './waves.js';
import {startManhunt, runManhunt, inBeam, watched} from './manhunt.js';
import {runBridge, runGates, closingGate, roomAhead, holdBack, bridgeOf, fly, cutOff} from './setpieces.js';
// Pure game state & rules. No DOM, no canvas.
//
// Track frame: the kart sits at z = 0 and x is its lateral position. Every other object has
// z = metres ahead of the kart (negative = behind) and its own forward speed, so it moves by
// (its speed - kart speed) each second. Static things have speed 0 and stream past.
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const mix=(a,b,t)=>a+(b-a)*t;
const rnd=(a,b)=>a+Math.random()*(b-a);
const pick=a=>a[Math.floor(Math.random()*a.length)];
export const HEAT_NAMES=['Clear','Suspicious','Wanted','Hunted','Cornered','Most Wanted'];
const LANE=LIMIT;                          // half-width of the drivable road
const SIGHT=50;                 // a cop further than this has lost sight of you
export const TOP=34, NITRO_TOP=48, BLOWN_TOP=23;
// Handling. Bends carry the kart toward the outside at CORNER * speed^2 * curvature (m/s):
// about 6.6 m/s at top speed in the tightest bend (70% steering holds it) and 13 m/s on
// nitro, more than full steering (9.5 m/s) can hold. A drift (handbrake, or brake while
// steering hard) cancels most of that carry, bleeds a little speed and refills nitro.
// Hitting a barrier faster than WALL_HIT m/s costs speed.
export const CORNER=.7, STEER=9.5, DRIFT_MIN=20, WALL_HIT=5;
export const DEBT=9000;                    // what the cottage costs in free drive
// The limit is 130 km/h: gas alone stays under it, nitro doesn't.
export const SPEED_LIMIT=36;

export const ZONES=[
 {id:'plaza',name:'Docklands',sky:['#6fb8e0','#ffe9b8'],grass:'#6fa15a',road:['#e4cf94','#dcc485'],edge:'#4f8a46'},
 {id:'beach',name:'Beach Highway',sky:['#6fd0e6','#fff1c9'],grass:'#d8c489',road:['#cdbf9a','#c3b48d'],edge:'#2f7fae'},
 {id:'orchard',name:'Orchard Back Roads',sky:['#7cc0e0','#ffe6ad'],grass:'#5e9a4d',road:['#c9a46b','#bd9860'],edge:'#8a5a2e'},
 {id:'cliff',name:'Cliffside Museum Loop',sky:['#5f9fd6','#f2d9b0'],grass:'#8a8270',road:['#b7aa94','#aa9d87'],edge:'#55504a'},
 {id:'airport',name:'Airport Runway',sky:['#6fb8e0','#dfe9ef'],grass:'#7f8f78',road:['#555a5e','#4b4f52'],edge:'#e8e040'},
];
const ZONE_LEN=LAP/ZONES.length;
export function zoneAt(distance){
 return ZONES[Math.floor(Math.max(0,distance)/ZONE_LEN)%ZONES.length];
}

const PAINT=['#7fc8a9','#f2c94c','#e98aa8','#9ab8f2','#f4f1ea','#c9a2e8','#f29a6a','#8fd16a'];

export function newRun(carry={}){
 const state={
  x:0,vx:0,pushX:0,distance:carry.distance||0,speed:20,
  heading:0,yawRate:0,slip:0,wheel:0,lateralG:0,pitchRate:0,pitch:0,rollRate:0,roll:0,
  wetness:0,throttle:1,brakePressure:0,
  drift:0,driftT:0,driftLet:0,slide:0,corner:0,wallT:0,wallHit:0,
  nitro:1,nitroOn:false,boost:0,braking:false,stun:0,tires:0,damage:0,scrape:0,
  route:0,u:0,half:LIMIT,
  heat:carry.heat||1,mode:'patrol',bust:0,bustPeak:0,counted:0,how:null,evade:0,cool:0,bounty:0,
  due:carry.due||newDue(),strikes:carry.strikes||0,payments:carry.payments||0,missed:carry.missed||0,
  banked:carry.banked||0,takedowns:carry.takedowns||0,busts:carry.busts||0,escapes:carry.escapes||0,
  debt:carry.debt??DEBT,coinsEarned:0,
  reinforce:5,roadblockT:14,bruiserT:22,copterT:0,trafficT:2,callT:0,sweepT:24,next:18,
  nextCool:(carry.distance||0)+70,nextBreaker:(carry.distance||0)+120,nextPost:(carry.distance||0)+130,post:0,
  wave:newWave(),gateNext:true,calm:false,cordon:null,noticed:0,hidden:false,y:0,vy:0,rise:0,air:false,
  tactic:'hunt',tacticT:10,slotT:0,attackT:2.5,pitT:6,boxed:false,fish:0,spinDir:0,spinT:0,
  objects:[],time:0,played:carry.played||0,pursuitT:0,peakHeat:Math.max(carry.peakHeat||1,carry.heat||1),spawns:true,
  won:false,busted:false,impounded:false,hit:false,caughtFlash:0,
 };
 return state;
}
// Back on the road after a bust. The debt, the payment clock and your strikes carry over, and so
// does most of the Heat: they know the kart now.
export function nextRun(s){
 return newRun({debt:s.debt,banked:s.banked,takedowns:s.takedowns,busts:s.busts,escapes:s.escapes,distance:s.distance,
  due:s.due,strikes:s.strikes,payments:s.payments,missed:s.missed,played:s.played,peakHeat:s.peakHeat,heat:Math.max(1,s.heat-1.5)});
}
// Something gave you away. Whoever saw it comes after you; if it was a camera, a cruiser is sent.
export function startChase(s,cause,events=[],unit=null){
 if(s.mode==='pursuit')return unit;
 const again=s.mode==='cooldown';
 // found again part way through getting away: they pick up at the wave they were on
 s.wave=again&&s.wave?{...newWave(s.wave.n),name:s.wave.name}:newWave();s.cordon=null;s.noticed=0;s.calm=false;
 s.mode='pursuit';s.evade=0;letGo(s);s.cool=0;s.lostT=0;s.callT=0;s.reinforce=again?4:6;
 s.tactic='hunt';s.tacticT=8;s.slotT=0;s.attackT=Math.max(s.attackT,2);
 const o=unit||spawnPursuer(s,'nephew',-34);
 o.role=null;o.rush=3;
 // and everyone who was out looking has you too
 for(const c of s.objects)if(c.role==='search'||c.role==='off'){c.role=null;c.rush=2;}
 // any other cruiser parked up ahead hears the call and lies in wait
 for(const c of s.objects)if(c.role==='parked'&&c!==o&&c.z>20)c.role='ambush';
 events.push({kind:'spotted',o,cause});
 return o;
}

// ---------------------------------------------------------------- spawning
function groundCops(s){return s.objects.filter(o=>o.type==='pursuer'&&!o.flies&&!o.wrecked&&!o.oncoming);}
export function spawnPursuer(s,kind,z,extra={}){
 const spec=COPS[kind];
 const o={type:'pursuer',kind,...spec,z,x:clamp(s.x+(s.x>0?-2.8:2.8),-LANE,LANE),speed:s.speed,vx:0,
  hp:spec.hp,maxHp:spec.hp,role:null,slot:null,act:null,actT:0,windup:0,side:s.x>0?-1:1,route:0,u:0,stun:0,wrecked:false,spin:0,yaw:0,tires:0,...extra};
 s.objects.push(o);
 return o;
}
function spawnTraffic(s){
 const near=s.objects.filter(o=>(o.type==='traffic'||o.type==='blockvan'||o.type==='barrier'||o.type==='spikes'||o.role==='ambush')&&o.z>62);
 // never fill the road: at most two cars in any stretch
 if(near.length>1)return;
 const lanes=LANES.filter(x=>!near.some(o=>Math.abs(o.x-x)<1.2));
 const kind=pick(['hatch','hatch','sedan','sedan','pickup']);
 s.objects.push({type:'traffic',kind,...TRAFFIC[kind],x:pick(lanes)+rnd(-.2,.2),z:rnd(88,105),
  speed:kind==='pickup'?rnd(10,14):rnd(13,20),cruise:0,vx:0,stun:0,wrecked:false,spin:0,yaw:0,color:pick(PAINT),passed:false});
}
// Three of the four lanes are shut and one is always clean, but never the lane you're in.
// What shuts them gets nastier with heat: barriers, then parked cruisers, then spikes by the gap.
export function spawnRoadblock(s,lvl){
 const z=95,id=s.time;
 const mine=LANES.reduce((a,b)=>Math.abs(b-s.x)<Math.abs(a-s.x)?b:a);
 const gap=pick(LANES.filter(x=>x!==mine)),g=LANES.indexOf(gap);
 const shut=LANES.filter(x=>x!==gap);
 const spikes=lvl>=4?pick(shut.filter(x=>Math.abs(LANES.indexOf(x)-g)===1)):null;
 const vans=shut.filter(x=>x!==spikes).sort(()=>Math.random()-.5).slice(0,lvl>=3?2:1);
 for(const x of shut){
  if(x===spikes)s.objects.push({type:'spikes',x,z,w:1.35,l:.4,hit:false,rb:id});
  else if(vans.includes(x))s.objects.push({type:'blockvan',x,z:z+rnd(-.9,.9),speed:0,vx:0,w:1.5,l:1.6,mass:9,yaw:(x<gap?1:-1)*rnd(.5,.7),rb:id});
  else s.objects.push({type:'barrier',x,z,w:.95,broken:false,rb:id});
 }
 s.objects.push({type:'roadblock',x:0,z,id,crashed:false,done:false});
}
// Pursuit breakers stand on the shoulder. Clip a leg and the whole thing comes down across the
// road a moment later, on whoever is chasing you.
export const BREAKERS={tower:{reach:9.2,label:'water tower'},billboard:{reach:8.2,label:'billboard'}};
const FALL=.5;                              // seconds from the clip to the ground
const breakerSpot=d=>{
 const section=Math.floor(d/CHUNK);
 return section%4===3&&!passingWidth(d,-1)&&![-1,0,1].some(k=>{const m=(section+k+.5)*CHUNK;return bypassAt(m)||tunnelAt(m)||streetAt(m,12);});
};
export function spawnBreaker(s,z,side=Math.random()<.5?-1:1,kind=pick(Object.keys(BREAKERS))){
 const o={type:'breaker',kind,side,x:side*(HALF-.75),z,reach:BREAKERS[kind].reach,broken:false,fall:0,caught:0};
 s.objects.push(o);return o;
}
// Hedge hideouts grow over the shoulder, out of the racing line.
function spawnCooldown(s,z){
 if(plainRoad(s.distance+z,4))s.objects.push({type:'cooldown',x:freeSide(s.distance+z)*(LANE-.5),z,r:1.4,route:0});
 else return false;
 return true;
}
// A side of the road with no lane, turn-off or tunnel wall opening onto it here.
function freeSide(d){
 const cut=bypassAt(d),st=streetAt(d,14);
 return cut?-cut.side:st?-st.street.side:Math.random()<.5?-1:1;
}

export function maybeSpawnCooldown(s){
 if(s.distance+70<s.nextCool)return;
 if(!spawnCooldown(s,70+Math.random()*10))return;          // no shoulder here: try a little further on
 s.nextCool=s.distance+560+Math.random()*240;
}
// A gate that shuts on you has to stand where you can take it flat out: not on a tight bend.
export const fairGate=d=>plainRoad(d+140,8)&&[110,140].every(k=>Math.abs(curvature(d+k))<.0065);
// Called by the game as new road comes into view. The road itself stays clear: pursuit breakers
// stand beside it a few hundred metres apart, and coins only line the nitro bypasses.
export function row(s,z){
 const d=s.distance+z,cut=bypassAt(d);
 if(cut&&cut.width>2.5)s.objects.push({type:'coin',x:cut.side*(LANE+cut.width*.62),z,value:25,taken:false});
 // Every side street has a place to hide halfway down, off its far side: you have to swerve for it.
 const here=streetAt(d);
 if(!s.rally&&here&&here.t<=here.street.length/2&&here.t+10>here.street.length/2)
  s.objects.push({type:'cooldown',x:routeLine(here.street.id,d)+here.street.side*1.75,z,r:1.25,route:here.street.id});
 // Speed cameras and parked cruisers take turns, a few hundred metres apart.
 if(d>=s.nextPost&&Math.abs(toBridge(d))>BRIDGE.leaf+20&&!passingWidth(d,-1)&&!bypassAt(d)&&!tunnelAt(d)&&!tunnelAt(d-20)&&!(streetAt(d,10)&&!streetAt(d,10).split)){
  s.nextPost=d+190+Math.random()*110;
  const side=freeSide(d);
  if(s.post++%2===0||s.mode!=='patrol')s.objects.push({type:'camera',side,x:side*(HALF+1.1),z,flash:0,done:false});
  else if(s.spawns)spawnPursuer(s,'nephew',z,{role:'parked',x:side*(LANE-.1),speed:0,side:-side});
 }
 const middle=(Math.floor(d/CHUNK)+.5)*CHUNK;
 if(d>=s.nextBreaker&&breakerSpot(d)&&middle>d-10){
  spawnBreaker(s,middle-s.distance);
  s.nextBreaker=middle+560+Math.random()*200;
 }
}

// ---------------------------------------------------------------- collisions
const solid=o=>(o.type==='pursuer'&&!o.flies)||o.type==='traffic'||o.type==='blockvan';
// Resolve one overlapping pair along its shallower axis. Returns the closing speed.
function collide(a,b,events,s){
 const ox=(a.w+b.w)-Math.abs(a.x-b.x), oz=(a.l+b.l)-Math.abs(a.z-b.z);
 if(ox<=0||oz<=0)return 0;
 const ma=a.mass,mb=b.mass,sum=ma+mb;
 let impact=0;
 if(oz<ox*1.15){
  // nose to tail: the rear car is the faster one
  const [rear,front]=a.z<b.z?[a,b]:[b,a];
  const rv=rear.speed-front.speed;
  if(rv>0){
   const mr=rear.mass,mf=front.mass,vc=(mr*rear.speed+mf*front.speed)/(mr+mf),e=.35;
   rear.speed=vc-e*rv*mf/(mr+mf);front.speed=vc+e*rv*mr/(mr+mf);
   impact=rv;rear.hitFront=rv;front.hitRear=rv;
  }
  // The kart never moves in z (it is the frame), so whatever it hits takes the whole push.
  const push=oz+.01, dir=a.z<b.z?-1:1;
  if(!a.fixed||b.isKart)a.z+=dir*push*(a.isKart?0:b.isKart?1:mb/sum);
  if(!b.fixed||a.isKart)b.z-=dir*push*(b.isKart?0:a.isKart?1:ma/sum);
 }else{
  const dir=a.x<b.x?-1:1;               // a is pushed this way
  const rvx=(a.vx-b.vx)*-dir;           // closing lateral speed
  a.x+=dir*ox*mb/sum;b.x-=dir*ox*ma/sum;
  impact=Math.max(1.5,rvx);
  const j=impact*.8;
  a.shove=(a.shove||0)+dir*j*mb/sum*2;b.shove=(b.shove||0)-dir*j*ma/sum*2;
  // whoever swung into the other did the ramming
  a.rammed=Math.max(a.rammed||0,(a.vx*-dir)||0);b.rammed=Math.max(b.rammed||0,(b.vx*dir)||0);
  a.bump=impact;b.bump=impact;
 }
 return impact;
}

function damageCop(s,cop,amount,events,cause){
 if(cop.wrecked||cop.flies||amount<=0)return;
 cop.hp-=amount;
 if(cop.hp<=0){
  cop.hp=0;cop.wrecked=true;cop.spin=(Math.random()<.5?-1:1)*rnd(3,6);
  s.bounty+=cop.bounty;s.takedowns++;s.wave.wrecked++;s.heat=Math.min(5,s.heat+.15);s.nitro=Math.min(1,s.nitro+.35);
  // It radios for backup on the way down. Take out the last one in sight, though, and there's
  // nobody left to call it in: that's your window to disappear.
  const left=groundCops(s).some(c=>Math.abs(c.z)<SIGHT&&!c.apart&&c.role!=='parked');
  s.reinforce=left?Math.min(s.reinforce,3):Math.max(s.reinforce,6);
  events.push({kind:'takedown',o:cop,bounty:cop.bounty,cause});
 }
}

// ---------------------------------------------------------------- cop & traffic brains
function driveCop(s,car,dt,lvl){
 if(car.flies){
  car.fuel-=dt;
  const tz=car.fuel>0?-7+Math.sin(s.time*.7)*2:-90;
  car.z=mix(car.z,tz,1-Math.exp(-(car.fuel>0?1.2:.35)*dt));
  car.x=mix(car.x,s.x,1-Math.exp(-1.6*dt));
  car.speed=s.speed;
 }else if(car.wrecked){
  car.speed=mix(car.speed,0,1-Math.exp(-1.3*dt));
  car.vx=mix(car.vx,0,1-Math.exp(-2*dt));
  car.yaw+=car.spin*dt*Math.min(1,car.speed/12+.15);car.spin*=Math.exp(-1.2*dt);
  car.x+=car.vx*dt;
 }else driveUnit(s,car,dt,lvl);
}
// Traffic sees what's ahead in its own lane, no more.
function carAhead(s,car,range){
 let best=null;
 for(const o of s.objects){
  if(o===car||!(solid(o)||o.type==='spikes'||(o.type==='barrier'&&!o.broken)))continue;
  const dz=o.z-car.z;
  if(dz>0&&dz<range&&Math.abs(o.x-car.x)<(o.w||.85)+car.w+.3&&(!best||dz<best.z-car.z))best=o;
 }
 return best;
}
function driveTraffic(s,car,dt){
 if(car.wrecked){
  car.speed=mix(car.speed,0,1-Math.exp(-1.5*dt));car.vx=mix(car.vx,0,1-Math.exp(-2*dt));
  car.yaw+=car.spin*dt*Math.min(1,car.speed/10+.2);car.spin*=Math.exp(-1.4*dt);
  return;
 }
 if(!car.cruise)car.cruise=car.speed;
 car.stun=Math.max(0,car.stun-dt);
 const ob=carAhead(s,car,11);
 let vt=ob?Math.min(car.cruise,(ob.speed||0)):car.cruise;
 // the bridge is going up: pull over to the outside and wait, leaving the middle clear
 const bridge=bridgeOf(s);
 if(bridge?.lift>0&&car.z<bridge.z-BRIDGE.leaf&&car.z>bridge.z-90&&!s.route){
  vt=0;car.vx=mix(car.vx,clamp((car.x<0?-1:1)*(LANE-.2)-car.x,-2,2)*Math.min(1,car.speed/4),1-Math.exp(-4*dt));
  car.speed=mix(car.speed,vt,1-Math.exp(-1.6*dt));return;
 }
 if(car.stun<=0)car.speed=mix(car.speed,vt,1-Math.exp(-1.4*dt));
 car.vx=mix(car.vx,0,1-Math.exp(-3*dt));
}

// A clean drift of a second or more pays out on the exit; one that ends in a wall doesn't.
function endDrift(s,events,crashed=false){
 const t=s.driftT;
 s.drift=0;s.driftT=0;s.driftLet=0;
 if(crashed||t<1)return;
 const bounty=Math.round(t*30);
 if(s.mode==='pursuit')s.bounty+=bounty;
 events.push({kind:'drift',time:t,bounty:s.mode==='pursuit'?bounty:0});
}

// Metres of map covered per metre driven: a slanting street is longer than the road beside it.
const alongRoad=(route,d)=>route?1/Math.hypot(1,routeSlope(route,d)):1;
// Taking (or missing) a turn-off. Past the point where the street splits away there is a wedge of
// crash barrels between the two; hit it and it throws you onto whichever road is nearer.
function fork(s,before,events){
 const was=s.route,here=streetAt(s.distance);
 if(here?.split&&!streetAt(before)?.split){
  const c=routeLine(here.street.id,s.distance),side=here.street.side,out=s.x*side;
  const inner=c*side-STREET_LIMIT;
  if(out>LIMIT+.05&&out<inner-.05){
   const street=out>(LIMIT+inner)/2;
   s.route=street?here.street.id:0;
   s.x=side*(street?inner:LIMIT);s.pushX=side*(street?3:-3);s.vx=0;
   s.speed*=.45;s.stun=Math.max(s.stun,.35);s.damage=Math.min(1,s.damage+.1);s.hit=true;s.caughtFlash=.8;
   if(s.drift)endDrift(s,events,true);
   events.push({kind:'barrels',x:side*(LIMIT+inner)/2});
  }else s.route=out>=inner-.05?here.street.id:0;
  if(s.route)events.push({kind:'street',name:here.street.name,followed:groundCops(s).filter(o=>!o.role&&o.z<0&&o.z>-SIGHT).length});
 }else s.route=chooseRoute(was,s.distance,s.x);
 const left=was&&!s.route&&streetAt(before);
 if(left&&left.t>left.street.length/2)events.push({kind:'rejoin'});
}

// ---------------------------------------------------------------- the step
export function advance(s,dt,input){
 if(s.won||s.busted||dt<=0)return [];
 const inp=typeof input==='number'?{steer:input}:input||{};
 const events=[];
 const lvl=Math.min(5,Math.floor(s.heat));
 s.time+=dt;s.played+=dt;

 // --- the kart: steering against the bend, handbrake drift, gas (automatic unless coasting), brake, nitro
 const blown=s.tires>0;
 s.stun=Math.max(0,s.stun-dt);s.wallT=Math.max(0,s.wallT-dt);
 const steer=clamp(inp.steer||0,-1,1)*(s.air?.3:1);
 // Knocked into a spin by a PIT: steer the way the tail is going to catch it early.
 s.fish*=Math.exp(-1.6*dt);
 if(s.spinDir){
  if(steer*s.spinDir>.4)s.stun=Math.max(0,s.stun-dt*1.6);
  s.spinT+=dt;
  if(s.stun<=0){if(s.spinT<.6)events.push({kind:'pitSaved'});s.spinDir=0;s.fish*=.4;}
 }
 const grip=(blown?.6:1)*(s.stun>0?.35:1)*(1+.08*(s.parts?.tyres||0))*(1+.05*s.wetness*(s.parts?.aero||0));
 // Start a drift with the handbrake, or by braking while steering hard at speed.
 if(!s.drift&&s.speed>DRIFT_MIN&&s.stun<=0&&Math.abs(steer)>.3&&(inp.drift||(inp.brake&&Math.abs(steer)>.6))){
  s.drift=Math.sign(steer);s.driftT=0;s.driftLet=0;events.push({kind:'driftStart'});
 }
 if(s.drift){
  s.driftT+=dt;
  // It holds while the wheel stays turned into the slide; straighten up to catch it.
  if(steer*s.drift>.2||inp.drift)s.driftLet=0;else s.driftLet+=dt;
  if(s.driftLet>.3||s.speed<DRIFT_MIN-4||s.stun>0)endDrift(s,events);
 }
 s.slide=mix(s.slide,s.drift?1:0,1-Math.exp(-(s.drift?7:4)*dt));
 s.corner=-CORNER*s.speed*s.speed*(curvature(s.distance)+routeCurve(s.route,s.distance));
 s.wetness=clamp(inp.wetness||0,0,1)*((tunnelAt(s.distance)||underDeck(s.distance,s.x)) ? .08 : 1);
 steerCar(s,dt,inp,steer,grip,STEER);
 s.x+=(s.vx+s.pushX)*dt;s.pushX*=Math.exp(-5*dt);
 s.scrape=0;s.wallHit=0;
 const [lo,hi]=roadBounds(s.route,s.distance);
 if(s.x>hi||s.x<lo){
  const side=s.x>hi?1:-1,into=(s.vx+s.pushX)*side;
  s.scrape=side;s.x=side>0?hi:lo;
  if(into>WALL_HIT&&s.wallT<=0){
   // a real hit: it knocks you back off the barrier and costs speed
   s.wallHit=into;s.wallT=.5;
   s.speed=Math.max(10,s.speed-into*1.85);
   s.damage=Math.min(1,s.damage+into*.005);
   s.pushX=-side*into*.5;s.vx*=.25;s.heading*=.25;s.yawRate=0;
   s.hit=true;s.caughtFlash=Math.max(s.caughtFlash,Math.min(.8,.2+into*.04));
   if(s.drift)endDrift(s,events,true);
   events.push({kind:'wall',impact:into});
  }else{
   if(into>1.5)s.speed*=1-.6*dt;     // grinding along it
   if(s.pushX*side>0)s.pushX=0;
  }
 }
 s.braking=!!inp.brake||!!(inp.drift&&s.drift);
 s.nitroOn=!!inp.nitro&&s.nitro>.02&&s.stun<=0&&!inp.brake;
 if(s.nitroOn)s.nitro=Math.max(0,s.nitro-dt*.3/(1+.2*(s.parts?.nitro||0)));else s.nitro=Math.min(1,s.nitro+dt*.03);
 if(s.drift&&s.speed>24)s.nitro=Math.min(1,s.nitro+dt*(s.parts?.riptide?.16:.08)*s.slide);
 const top=blown?BLOWN_TOP:s.nitroOn?NITRO_TOP:TOP;
 let acc;
 if(inp.brake)acc=-26*s.brakePressure*(1-.24*s.wetness)*(1+.15*(s.parts?.brakes||0));
 else if(s.speed<top){
   const band=s.speed<20?1+.08*(s.parts?.gearbox||0):1+.06*(s.parts?.exhaust||0);
   acc=s.nitroOn?((top-s.speed)*.5+9)*(1+.1*(s.parts?.turbo||0)):
   ((top-s.speed)*.5+1.2)*s.throttle*(1-.09*s.wetness)*(1+.12*(s.parts?.engine||0))*band-4*(1-s.throttle);
 }
 else acc=(top-s.speed)*.9-4*(1-s.throttle);
 if(s.drift&&!inp.brake)acc=inp.drift?Math.min(acc,-4):acc*.45;   // a slide scrubs speed
 if(s.stun>0)acc=Math.min(acc,-3);
 settleBody(s,dt,acc);
 s.speed=clamp(s.speed+(s.air?0:acc)*dt,0,54);
 // held at a raised bridge
 const room=roomAhead(s),bridge=bridgeOf(s);
 if(s.speed*dt>=room){
  if(!bridge.waiting){bridge.waiting=dt;events.push({kind:'bridgeShut',impact:s.speed});if(s.speed>12){s.hit=true;s.caughtFlash=.8;s.damage=Math.min(1,s.damage+.1);}}
  s.speed=0;
 }
 if(bridge?.waiting)bridge.waiting+=dt;
 s.boost=mix(s.boost,s.nitroOn?1:0,1-Math.exp(-6*dt));
 const oldDistance=s.distance,pace=alongRoad(s.route,s.distance);
 s.distance+=s.speed*pace*Math.cos(Math.atan2(s.vx,s.speed))*dt;
 // Convert the road-relative motion back to world coordinates.
 s.x+=routeLine(s.route,s.distance)-routeLine(s.route,oldDistance);
 fork(s,oldDistance,events);
 const spur=bypassAt(s.distance);
 if(spur && spur.local>=CHUNK*1.5 && spur.local-(s.distance-oldDistance)<CHUNK*1.5 && s.x*spur.side>LIMIT+.9){
  s.nitro=Math.min(1,s.nitro+.4);
  s.speed=Math.min(NITRO_TOP,s.speed+5);
  events.push({kind:'bypass'});
 }
 const [left,right]=roadBounds(s.route,s.distance);
 s.x=clamp(s.x,left,right);
 s.u=s.x-routeLine(s.route,s.distance);s.half=s.route?STREET_LIMIT:LIMIT+passingWidth(s.distance,Math.sign(s.x));
 for(const o of s.objects){
  o.apart=apart(s.route,s.distance,o.route||0,s.distance+o.z);
  // where it is across the road you are on
  o.u=o.x-routeLine(s.route,s.distance+o.z);
 }
 if(s.tires>0){s.tires=Math.max(0,s.tires-dt);if(s.tires===0)events.push({kind:'tiresFixed'});}
 if(s.hit){s.caughtFlash=Math.max(0,s.caughtFlash-dt*2);if(s.caughtFlash<=0)s.hit=false;}
 // a trickle for every second they're after you; cruising earns nothing
 const coinEarn=s.mode==='pursuit'?dt*(.5+lvl*.25):0;s.coinsEarned+=coinEarn;s.debt=Math.max(0,s.debt-coinEarn);

 // --- world motion
 runSquad(s,groundCops(s),dt,lvl,events);
 for(const o of s.objects){
  if(o.type==='pursuer'){driveCop(s,o,dt,lvl);if(!o.flies)holdBack(s,o,dt);}
  else if(o.type==='traffic')driveTraffic(s,o,dt);
  if(!o.flies){
   const was=oldDistance+o.z,rate=o.route?alongRoad(o.route,was):1;
   o.z+=(o.speed||0)*rate*dt-(s.distance-oldDistance);
   if(o.route&&o.speed)o.x+=routeLine(o.route,s.distance+o.z)-routeLine(o.route,was);
   if(o.vx){o.x+=o.vx*dt;}
   if(o.shove){o.x+=o.shove*dt;o.shove*=Math.exp(-4*dt);if(Math.abs(o.shove)<.05)o.shove=0;}
   if(o.type==='pursuer'||o.type==='traffic'){
    const at=s.distance+o.z,[l,r]=roadBounds(o.route||0,at),slack=o.wrecked?.5:0;
    if(o.type==='pursuer')o.route=chooseRoute(o.route,at,o.x);
    o.x=clamp(o.x,l-slack,r+slack);
   }
  }
 }

 // --- collisions between everything solid, the kart included
 const kart={isKart:true,route:s.route,apart:false,x:s.x,z:0,w:KART.w,l:KART.l,mass:KART.mass,speed:s.speed,vx:s.vx+s.pushX};
 const bodies=[kart,...s.objects.filter(solid)];
 for(const b of bodies){b.hitFront=b.hitRear=b.bump=b.rammed=b.struckBy=0;b.struck=null;b.fixed=b.type==='blockvan';}
 for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
  const a=bodies[i],b=bodies[j];
  if(a.isKart&&s.y>1.2)continue;                  // over the top of them
  if(Math.abs(a.z-b.z)>6||Math.abs(a.x-b.x)>4||(a.route||0)!==(b.route||0)&&a.apart!==b.apart)continue;
  if(a.fixed&&b.fixed)continue;
  // on a slanting street, compare positions across that street rather than across the map
  const off=a.route&&a.route===b.route?routeLine(b.route,s.distance+b.z)-routeLine(a.route,s.distance+a.z):0;
  b.x-=off;const hit=collide(a,b,events,s);b.x+=off;
  if(hit>(a.struckBy||0)){a.struck=b;a.struckBy=hit;}
  if(hit>(b.struckBy||0)){b.struck=a;b.struckBy=hit;}
 }
 for(const b of bodies)if(b.type==='blockvan')b.speed=0;
 // consequences for the kart
 const kartHit=Math.max(kart.hitFront,kart.hitRear,kart.bump);
 if(kartHit>0){
  // the ram bar takes some of the knock
  if(s.parts?.ram&&kart.speed<s.speed)kart.speed+=(s.speed-kart.speed)*.4;
  s.speed=Math.max(0,kart.speed);s.x=clamp(kart.x,left,right);
  if(kart.shove)s.pushX+=kart.shove;
  if(kartHit>3){s.damage=Math.min(1,s.damage+kartHit*.012);s.hit=true;s.caughtFlash=Math.min(1,.3+kartHit*.05);}
  if(kart.hitFront>14||kart.hitRear>9)s.stun=Math.max(s.stun,.25+kartHit*.03);
 }
 // a PIT: a unit swinging into the rear quarter turns the kart round its own nose
 for(const b of bodies)if(b.act==='pit'&&b.windup<=0&&b.bump>0&&b.z<-.4&&b.z>-3.4){
  const dir=b.x<s.x?1:-1;
  s.stun=Math.max(s.stun,1);s.spinDir=dir;s.spinT=0;s.fish=dir;s.pushX+=dir*3.2;s.speed*=.8;
  s.hit=true;s.caughtFlash=.7;b.act=null;s.attackT+=2.5;
  if(s.drift)endDrift(s,events,true);
  events.push({kind:'pit',o:b});
 }
 // consequences for everyone else
 for(const b of bodies){
  if(b.isKart)continue;
  const hit=Math.max(b.hitFront,b.hitRear,b.bump);
  if(!hit)continue;
  const byKart=Math.abs(b.z)<(b.l+KART.l+.3)&&Math.abs(b.x-s.x)<(b.w+KART.w+.3);
  if(b.type==='pursuer'){
   let dmg;
   if(byKart){
    // you rammed it: nose into its tail, or swung into its flank
    dmg=b.hitRear?Math.max(0,b.hitRear-1.5)*6:b.bump&&kart.rammed>2?kart.rammed*4.5:hit*2;
    if(b.hitFront)dmg=Math.max(0,b.hitFront-4)*2; // it rear-ended you
    if(b.oncoming)dmg=hit*.4;                     // meeting a bruiser head-on only hurts you
    else if(s.parts?.ram&&!b.hitFront)dmg*=1.6;   // the ram bar, unless it ran into the back of you
   }else{
    // It hit something that wasn't you. Trading paint with a running mate is nothing; ploughing
    // into traffic, a wreck or a roadblock is.
    const o=b.struck;
    dmg=!o||o.type==='pursuer'&&!o.wrecked?Math.max(0,hit-7)*3:Math.max(0,hit-4)*5;
   }
   if(hit>4)b.stun=Math.max(b.stun,.5);
   damageCop(s,b,dmg,events,byKart?'ram':'crash');
  }else if(b.type==='traffic'){
   b.stun=1;
   if(hit>9&&!b.wrecked){b.wrecked=true;b.spin=(Math.random()<.5?-1:1)*rnd(2,4);}
   if(byKart&&hit>4){s.bounty+=15;events.push({kind:'crash',o:b,impact:hit});}
  }else if(b.type==='blockvan'&&byKart&&hit>3){
   const rb=s.objects.find(o=>o.type==='roadblock'&&o.id===b.rb);if(rb)rb.crashed=true;
   events.push({kind:'crash',o:b,impact:hit});
  }
 }

 // Ram a cruiser that was minding its own business, or cause a crash in front of one, and it's on.
 if(s.mode==='patrol'||s.mode==='cooldown'){
  const hit=bodies.find(b=>b.type==='pursuer'&&b.role&&b.struck===kart&&b.struckBy>3);
  const saw=s.mode==='patrol'&&kartHit>6&&bodies.find(b=>b.type==='pursuer'&&b.role&&!b.wrecked&&!b.apart&&Math.abs(b.z)<35);
  if(hit||saw)startChase(s,hit?'rammed':'crash',events,hit?.wrecked?null:hit||saw);
 }

 // --- triggers: breakers, barriers, spikes, coins, hideouts, roadblocks, near misses
 const cops=s.objects.filter(o=>o.type==='pursuer'&&!o.flies&&!o.wrecked&&!o.apart);
 for(const o of s.objects){
  if(o.type==='breaker'){
   if(!o.broken&&Math.abs(o.z)<KART.l+.5&&Math.abs(o.x-s.x)<KART.w+.45){
    o.broken=true;s.nitro=Math.min(1,s.nitro+.2);s.speed*=.93;
    if(s.mode==='pursuit')s.bounty+=100;
    events.push({kind:'break',o,chased:cops.some(c=>c.z<0&&c.z>-45)});
   }
   if(o.broken){
    o.fall+=dt;
    if(o.fall>FALL*.7&&o.fall<5)for(const c of cops){
     if(c.wrecked||Math.abs(c.z-o.z)>c.l+1.7||(o.x-c.x)*o.side>o.reach-1.2)continue;
     o.caught++;c.speed*=.3;c.stun=1;damageCop(s,c,c.kind==='truck'?170:300,events,'breaker');
    }
   }
  }
  if(o.type==='barrier'&&!o.broken){
   if(Math.abs(o.z)<KART.l+.25&&Math.abs(o.x-s.x)<.9+KART.w){
    o.broken=true;s.speed*=s.parts?.ram?.93:.84;s.damage=Math.min(1,s.damage+.04);events.push({kind:'barrier',o});
   }else for(const c of cops)if(Math.abs(c.z-o.z)<c.l+.25&&Math.abs(c.x-o.x)<.9+c.w){o.broken=true;c.speed*=.85;damageCop(s,c,15,events,'crash');}
  }
  if(o.type==='spikes'&&!o.hit&&Math.abs(o.z)<KART.l&&Math.abs(o.x-s.x)<o.w+KART.w*.5){
   o.hit=true;s.tires=s.parts?.runflat?5:16;events.push({kind:'spiked',o});
  }
  if(o.type==='spikes')for(const c of cops)if(!c.tires&&Math.abs(c.z-o.z)<c.l&&Math.abs(c.x-o.x)<o.w+c.w*.5){
   c.tires=30;damageCop(s,c,60,events,'spikes');
  }
  if(o.type==='coin'&&!o.taken&&Math.abs(o.z)<1.2&&Math.abs(o.x-s.x)<.9){
   o.taken=true;s.debt=Math.max(0,s.debt-o.value);events.push({kind:'coin',o});
  }
  if(o.type==='camera'){
   o.flash=Math.max(0,o.flash-dt*2.2);
   if(!o.done&&o.z<1){
    o.done=true;
    if(s.speed>SPEED_LIMIT&&!s.route&&!s.parts?.scrambler){
     const kmh=Math.round(s.speed*3.6),bounty=Math.round((s.speed-SPEED_LIMIT)*18)+40;
     o.flash=1;s.bounty+=bounty;
     events.push({kind:'camera',o,kmh,bounty});
     if(s.mode==='patrol')s.callT=s.callT||1.4;
    }
   }
  }
  if(o.type==='cooldown'&&!o.used&&Math.abs(o.z)<o.r*1.1&&Math.abs(o.x-s.x)<o.r){
   o.used=true;
   if(s.mode==='cooldown'){
    // not with a light on you, or somebody right behind
    if(watched(s,cops))events.push({kind:'hideFail',o});
    else{s.hidden=true;events.push({kind:'hide',o});}
   }
   else if(s.mode==='pursuit'){
    const close=cops.some(c=>c.z>-40&&c.z<40)||s.objects.some(c=>c.flies&&airSight(s,c));
    if(close)events.push({kind:'hideFail',o});
    else{s.hideNow=true;events.push({kind:'hide',o});}
   }
  }
  if(o.type==='roadblock'&&!o.done&&o.z<-3){
   o.done=true;
   if(!o.crashed&&s.mode==='pursuit'){s.bounty+=150;events.push({kind:'roadblock',o});}
  }
  if(o.type==='traffic'&&!o.passed&&!s.route&&o.z<-o.l-KART.l){
   o.passed=true;
   if(!o.stun&&Math.abs(o.x-s.x)<o.w+KART.w+.6&&s.speed>24){
    s.nitro=Math.min(1,s.nitro+.08);if(s.mode==='pursuit')s.bounty+=20;events.push({kind:'nearMiss',o});
   }
  }
  if(o.type==='pursuer'&&o.oncoming&&!o.passed&&o.z<-o.l-KART.l){
   o.passed=true;
   if(Math.abs(o.x-s.x)>o.w+KART.w){s.bounty+=120;events.push({kind:'dodge',o});}
  }
 }

 // --- the chase itself, and whatever is about to shut in front of you
 fly(s,dt,events);
 runBridge(s,dt,lvl,events);
 runGates(s,dt,cops,events,(c,n)=>damageCop(s,c,n,events,'crash'));
 cutOff(s,cops,events);
 chase(s,dt,lvl,events);

 s.peakHeat=Math.max(s.peakHeat,s.heat);
 s.objects=s.objects.filter(o=>{
  if(o.type==='pursuer')return o.flies?o.z>-80:o.z>-75&&o.z<200;
  if(o.type==='breaker')return o.z>(o.broken?-60:-14);
  if(o.type==='traffic')return o.z>-30&&o.z<160;
  if(o.type==='roadblock'||o.type==='gate')return o.z>-20;
  if(o.type==='bridge')return o.z>-70;
  return o.z>-14&&!(o.type==='coin'&&o.taken)&&!(o.type==='barrier'&&o.broken&&o.z<-3);
 });
 if(s.debt<=0){s.won=true;events.push({kind:'won'});}
 // Miss a payment while nobody is after you and they come to collect.
 else if(!s.busted&&runDue(s,dt,events)&&s.mode==='patrol')startChase(s,'overdue',events);
 return events;
}

// Does a cruiser that is only looking around notice you? One parked or cruising sees what passes close
// by; one sweeping up from behind sees its own lane, in its headlights.
function spots(s,c){
 const side=Math.abs(c.x-s.x);
 if(c.role==='off')return false;
 return c.role==='search'?c.z>-6&&c.z<3&&side<1.9:Math.abs(c.z)<c.l+2&&side<2.3;
}
function airSight(s,c){
 return c.fuel>0 && !underDeck(s.distance,s.x) && !viaductAt(s.distance) && !tunnelAt(s.distance) && !tunnelAt(s.distance+c.z);
}
function chase(s,dt,lvl,events){
 const cops=groundCops(s);
 const copter=s.objects.find(o=>o.flies&&o.fuel>0);
 if(s.spawns){
  s.trafficT-=dt;
  if(s.trafficT<=0&&!bridgeOf(s)?.lift){
   // Keep spacing in metres at racing speeds, retaining the cap and open lanes.
   s.trafficT=rnd(2.2,4.5)*clamp(26/Math.max(1,s.speed),.65,1);
   if(s.objects.filter(o=>o.type==='traffic').length<5)spawnTraffic(s);
  }
 }
 if(s.mode==='patrol'){
  // Nobody is after you until you give them a reason. Heat cools slowly while you behave, but
  // above Heat 2 they know the kart and send a car sweeping past now and then.
  s.heat=Math.max(1,s.heat-dt*.008);
  if(s.callT>0){s.callT-=dt;if(s.callT<=0){startChase(s,'camera',events);return;}}
  for(const c of cops){
   if(c.apart||!c.role||c.role==='off')continue;
   const near=c.z>-14&&c.z<10;
   if(near&&c.role!=='search'&&s.speed>SPEED_LIMIT){startChase(s,'speeding',events,c);return;}
   if(lvl>=2&&(spots(s,c)||inBeam(s,c)&&(s.noticed+=dt*2)>1)){startChase(s,'known',events,c);return;}
  }
  s.sweepT-=dt;
  if(lvl>=2&&s.sweepT<=0&&s.spawns){
   s.sweepT=rnd(22,34);
   const lane=pick(LANES);events.push({kind:'patrol',o:spawnPursuer(s,'nephew',-55,{role:'search',x:lane,lane,speed:s.speed+6})});
  }
  return;
 }
 if(s.mode==='cooldown'){
  // They're still looking, lights sweeping the road, while the cordon closes ahead. Pass or be
  // passed close by and they have you, so keep a lane between you.
  const end=runManhunt(s,dt,cops);
  if(end&&!end.out){
   const gate=s.cordon.gate;
   startChase(s,end.cause||'sealed',events,end.found||null);
   // too late: the units manning it are waiting
   if(end.sealed&&s.spawns&&gate?.z>62)for(const side of [-1,1])spawnPursuer(s,'nephew',gate.z-7,{role:'ambush',x:side*(LANE-.15),speed:0,side:-side});
   return;
  }
  if(end)s.cool=1;                                           // clear of them
  for(const c of cops)if(!c.apart&&(c.role==='patrol'||c.role==='search'||c.role==='parked')&&spots(s,c)){
   startChase(s,'found',events,c);
   return;
  }
  if(s.spawns&&s.cool<.8&&Math.random()<dt*.14){
   if(!s.objects.some(o=>o.role==='patrol'||o.role==='parked'))events.push({kind:'patrol',o:spawnPursuer(s,'nephew',95,{role:'patrol',x:pick([LANES[0],LANES[3]]),speed:15})});
   else if(lvl>=2&&!s.objects.some(o=>o.role==='search')){
    const lane=pick(LANES);events.push({kind:'patrol',o:spawnPursuer(s,'nephew',-55,{role:'search',x:lane,lane,speed:s.speed+6})});
   }
  }
  if(end){
   s.cordon=null;s.hidden=false;s.noticed=0;s.wave=newWave();
   const bounty=Math.round(s.bounty);
   s.debt=Math.max(0,s.debt-bounty);s.banked+=bounty;s.bounty=0;s.escapes++;
   s.mode='patrol';s.sweepT=rnd(16,26);s.nextPost=s.distance+150;s.heat=Math.max(1,s.heat-.5);s.cool=0;s.tires=0;
   for(const o of s.objects)if(o.type==='pursuer'&&!o.wrecked&&o.role!=='parked')o.role='off';
   events.push({kind:'escaped',bounty,how:end.out});payIn(s,bounty,events);
  }
  return;
 }

 // pursuit
 s.pursuitT+=dt;
 s.heat=Math.min(5,s.heat+dt*.013);        // the rest of it comes in steps, one per wave
 s.bounty+=dt*8*Math.max(1,lvl);
 const seen=cops.filter(c=>!c.apart&&c.role!=='parked'&&c.z>-SIGHT&&c.z<SIGHT);
 // units on the main road while you're in a side street can't see you, but know where it comes out
 const cutting=s.route&&cops.some(c=>c.apart&&!c.role&&Math.abs(c.z)<70);
 const sighted=seen.length>0||!!(copter && airSight(s,copter));
 s.lostT=sighted?0:(s.lostT||0)+dt;
 const have=cops.filter(c=>c.role!=='parked'&&c.role!=='off');
 runWave(s,dt,lvl,have.filter(c=>Math.abs(c.z)<SIGHT+20).length,events);
 s.calm=restful(s);
 // backup only arrives with a wave, and while someone has eyes on you
 if(s.spawns&&s.lostT<.8&&!s.route&&s.wave.phase==='strike'){
  s.reinforce-=dt;
  const want=crewFor(lvl,s.wave.n);
  if(s.reinforce<=0&&s.wave.send>0&&have.length<want.length){
   const counts={};for(const c of have)counts[c.kind]=(counts[c.kind]||0)+1;
   const need={};for(const k of want)need[k]=(need[k]||0)+1;
   const kind=Object.keys(need).find(k=>(counts[k]||0)<need[k]);
   const clear=plainRoad(s.distance+95,4)&&!bypassAt(s.distance+95)&&!streetAt(s.distance+95,20)&&!s.objects.some(o=>o.z>70&&o.type!=='coin');
   // Backup is radioed ahead when it can be: a unit waits on the shoulder and pulls out in front.
   // Otherwise it comes up from behind, out of sight at first: nitro away and it never sees you.
   if(kind&&lvl>=2&&clear&&kind!=='truck'&&Math.random()<.45){
    const side=Math.random()<.5?-1:1;
    events.push({kind:'ambush',o:spawnPursuer(s,kind,95,{role:'ambush',x:side*(LANE-.15),speed:0,side:-side})});
   }else if(kind)spawnPursuer(s,kind,-rnd(SIGHT+6,SIGHT+14));
   if(kind){s.wave.send--;s.reinforce=Math.max(1.2,2.6-lvl*.3);}else s.reinforce=1;
  }
  if(lvl>=2){
   s.roadblockT-=dt;
   const busy=s.objects.some(o=>o.type==='roadblock'||o.type==='gate'||o.type==='bridge'&&(o.lift>0||Math.abs(o.z-95)<50));
   // from Heat 3 every other one is a gate that is already closing: get there first. It waits a
   // few seconds for a good place to stand.
   const gate=lvl>=3&&s.gateNext&&s.roadblockT>-7,there=gate?fairGate(s.distance):!streetAt(s.distance+95,30);
   if(s.roadblockT<=0&&!busy&&there){
    if(gate){closingGate(s,140,lvl);events.push({kind:'gateAhead'});}
    else{spawnRoadblock(s,lvl);events.push({kind:'roadblockAhead'});}
    s.gateNext=!s.gateNext;s.roadblockT=rnd(12,18);
   }
  }
  if(lvl>=4){
   s.bruiserT-=dt;
   if(s.bruiserT<=0&&!s.objects.some(o=>o.oncoming)){
    spawnPursuer(s,'bruiser',130,{role:'charge',oncoming:true,x:LANES.reduce((a,b)=>Math.abs(b-s.x)<Math.abs(a-s.x)?b:a),speed:-16});
    s.bruiserT=rnd(11,17);events.push({kind:'bruiserAhead'});
   }
  }
  s.copterT-=dt;
  if(s.heat>=4.5&&!copter&&s.copterT<=0){spawnPursuer(s,'copter',-20,{fuel:28});s.copterT=50;events.push({kind:'copter'});}
 }
 // Busted: stopped with a cop on you, or crowded by two or more at any speed
 const how=squeeze(s,cops,dt,lvl,events);
 if(how){
  const fine=250+lvl*150,lost=Math.round(s.bounty);
  s.debt=Math.min(99999,s.debt+fine);s.bounty=0;s.busted=true;s.busts++;s.strikes++;s.impounded=s.strikes>=STRIKES;
  events.push({kind:'busted',fine,lost,how,strikes:s.strikes,impounded:s.impounded});
  return;
 }
 // Evade: nobody has sight of you
 if(!sighted)s.evade=Math.min(1,s.evade+dt/3.8*(cutting?.4:1)*(s.parts?.blackout?1.4:1));
 else s.evade=Math.max(0,s.evade-dt*.8);
 if(s.evade>=1||s.hideNow){
  // they've lost you, and start to look
  letGo(s);startManhunt(s,lvl);
  events.push({kind:'evaded',far:Math.round(s.cordon.at-s.distance),secs:s.cordon.left});
 }
}
