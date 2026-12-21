// Pure game state & rules. No DOM, no canvas.
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const mix=(a,b,t)=>a+(b-a)*t;
export const HEAT_NAMES=['Clear','Suspicious','Wanted','Hunted','Cornered','Most Wanted'];
const LANE=3.1; // half-width of the drivable road in world units

export const ZONES=[
 {id:'plaza',name:'Town Plaza',sky:['#6fb8e0','#ffe9b8'],grass:'#6fa15a',road:['#e4cf94','#dcc485'],edge:'#4f8a46'},
 {id:'beach',name:'Beach Highway',sky:['#6fd0e6','#fff1c9'],grass:'#d8c489',road:['#cdbf9a','#c3b48d'],edge:'#2f7fae'},
 {id:'orchard',name:'Orchard Back Roads',sky:['#7cc0e0','#ffe6ad'],grass:'#5e9a4d',road:['#c9a46b','#bd9860'],edge:'#8a5a2e'},
 {id:'cliff',name:'Cliffside Museum Loop',sky:['#5f9fd6','#f2d9b0'],grass:'#8a8270',road:['#b7aa94','#aa9d87'],edge:'#55504a'},
 {id:'airport',name:'Airport Runway',sky:['#6fb8e0','#dfe9ef'],grass:'#7f8f78',road:['#555a5e','#4b4f52'],edge:'#e8e040'},
];
const ZONE_LEN=240;
export function zoneAt(distance){
 return ZONES[Math.floor(Math.max(0,distance)/ZONE_LEN)%ZONES.length];
}

export function newRun(){
 const state={
  x:0,vx:0,distance:0,speed:14,boost:0,escape:0,reinforce:5,
  heat:0,heatT:0,debt:5000,coinsEarned:0,
  jump:0,hit:false,hitAt:0,caughtFlash:0,
  objects:[],next:18,nextCool:70,dead:false,won:false,
  combo:0,comboAt:0,peakHeat:0,
 };
 spawnPursuer(state,'nephew',6.5);
 return state;
}

// Track coordinates are positive ahead. Chase cars travel forward in the
// same frame as the kart, so only the speed difference changes the gap.
function spawnPursuer(state,kind,gap){
 const spec={
  nephew:{pace:1.45,turn:4.9,r:.85,contact:2.45},
  truck:{pace:1.75,turn:3.5,r:1.15,contact:2.95},
  copter:{pace:2,turn:6,r:1.3,contact:6,flies:true},
 }[kind];
 state.objects.push({type:'pursuer',kind,...spec,z:-gap,x:state.x>0?-1.6:1.6,
  speed:state.speed,vx:0,brake:0,caught:false});
}

function chase(s,dt,events){
 const crew=s.objects.filter(o=>o.type==='pursuer');
 s.reinforce-=dt;
 if(s.escape<=0&&s.reinforce<=0){
  const kinds=['nephew'];
  if(s.heat>=2.5)kinds.push('truck');
  if(s.heat>=4.8)kinds.unshift('copter');
  const missing=kinds.find(k=>!crew.some(o=>o.kind===k));
  if(missing){
   spawnPursuer(s,missing,crew.length?13:9);
   s.reinforce=4;
  }
 }
 for(const car of crew){
  car.brake=Math.max(0,car.brake-dt);
  const dx=s.x-car.x, miss=Math.abs(dx)>car.r+.38;
  const traffic=!car.flies&&crew.some(p=>p!==car&&!p.flies&&p.z>car.z&&p.z-car.z<3.6&&Math.abs(p.x-car.x)<1.8);
  const target=traffic?(car.x<0?-2.6:2.6):s.x;
  // Vans commit to a line, trucks turn more slowly. A last-second
  // swerve forces an overshoot and buys time to reach the next stall.
  car.vx=mix(car.vx,clamp((target-car.x)*2.25,-car.turn,car.turn),1-Math.exp(-4*dt));
  car.x=clamp(car.x+car.vx*dt,-LANE,LANE);
  if(miss&&car.z>=-car.contact-.55&&!car.brake)car.brake=.8;
  const pace=car.caught?-8:car.brake?-6:traffic?-1.4:car.pace+s.heat*.14;
  car.speed=mix(car.speed,Math.max(0,s.speed-s.boost*3.5+pace),1-Math.exp(-3.5*dt));
  car.z+=(car.speed-s.speed)*dt;
  if(car.z>=-car.contact){
   car.z=-car.contact;
   if(!miss&&!car.caught&&!car.brake&&!s.hit&&!traffic){
    car.caught=true;s.hit=true;s.caughtFlash=1;s.speed*=.84;
    const loss=Math.round(80+s.heat*40);
    s.debt=Math.min(s.debt+loss,99999);s.heat=Math.min(5,s.heat+1.4);
    events.push({kind:'caught',o:car,loss});
    s.reinforce=Math.max(s.reinforce,4.5);
   }
  }
 }
}
function spawnBreaker(state,z){
 const kinds=['crate','stall','beehive','fence'];
 state.objects.push({type:'breaker',kind:kinds[Math.floor(Math.random()*kinds.length)],x:(Math.random()*2-1)*2.6,z,broken:false});
}
function spawnCooldown(state,z){
 state.objects.push({type:'cooldown',x:(Math.random()*2-1)*1.6,z,r:1.4});
}
function spawnCoin(state,z){
 state.objects.push({type:'coin',x:(Math.random()*2-1)*2.4,z,value:10+Math.floor(Math.random()*30),taken:false});
}

export function maybeSpawnCooldown(state){
 if(state.distance+70<state.nextCool)return;
 spawnCooldown(state,70+Math.random()*10);
 state.nextCool=state.distance+140+Math.random()*80;
}

export function row(state,z){
 const heatLevel=Math.floor(state.heat);
 if(heatLevel>=4 && Math.random()<.08)spawnBreaker(state,z+2);
 else if(Math.random()<.28)spawnBreaker(state,z);
 if(Math.random()<.22)spawnCoin(state,z);
}

export function advance(state,dt,steer){
 if(state.dead||state.won)return [];
 const events=[];
 state.vx=mix(state.vx,steer*9.5,clamp(dt*6,0,1));
 state.x=clamp(state.x+state.vx*dt,-LANE,LANE);

 state.boost=Math.max(0,state.boost-dt);
 state.escape=Math.max(0,state.escape-dt);
 const pursued=state.objects.some(o=>o.type==='pursuer'&&!o.caught);
 state.heatT+=dt;
 state.heat=clamp(state.heat+dt*(pursued?.11:-.12),0,5);
 state.speed=mix(state.speed,26+state.heat*3+state.boost*5,1-Math.exp(-.95*dt));
 state.distance+=state.speed*dt;
 const earn=dt*(2+state.heat*1.5);state.coinsEarned+=earn;state.debt=Math.max(0,state.debt-earn);
 if(state.hit){state.caughtFlash=Math.max(0,state.caughtFlash-dt*2);if(state.caughtFlash<=0)state.hit=false;}

 for(const o of state.objects){
  if(o.type==='pursuer')continue;
  o.z-=state.speed*dt;
  if(o.type==='cooldown'&&!o.used&&Math.abs(o.z)<o.r*1.1&&Math.abs(o.x-state.x)<o.r){
   o.used=true;state.escape=4;state.heat=Math.max(0,state.heat-1.5);
   for(const car of state.objects)if(car.type==='pursuer')car.caught=true;
   events.push({kind:'escape',o});
  }
  if(o.type==='breaker'&&!o.broken&&Math.abs(o.z)<1.3&&Math.abs(o.x-state.x)<1.1){
   o.broken=true;
   state.boost=1.25;
   for(const p of state.objects)if(p.type==='pursuer'&&!p.flies&&p.z>-8&&Math.abs(p.x-o.x)<1.7)p.brake=.72;
   events.push({kind:'break',o});
  }
  if(o.type==='coin'&&!o.taken&&Math.abs(o.z)<1.2&&Math.abs(o.x-state.x)<.9){
   o.taken=true;state.debt=Math.max(0,state.debt-o.value);events.push({kind:'coin',o});
  }
 }
 chase(state,dt,events);
 state.peakHeat=Math.max(state.peakHeat,state.heat);
 state.objects=state.objects.filter(o=>o.type==='pursuer'?o.z>-19:o.z>-14&&!(o.type==='coin'&&o.taken)&&!(o.type==='breaker'&&o.broken&&o.z<-3));
 if(state.debt<=0){state.won=true;events.push({kind:'won'});}
 return events;
}
