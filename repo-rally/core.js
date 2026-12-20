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
 return {
  x:0,vx:0,distance:0,speed:11,
  heat:0,heatT:0,debt:5000,coinsEarned:0,
  jump:0,hit:false,hitAt:0,caughtFlash:0,
  objects:[],next:18,nextCool:70,dead:false,won:false,
  combo:0,comboAt:0,peakHeat:0,
 };
}

function spawnPursuer(state,kind,z){
 const specs={
  nephew:{speed:13.2,turn:2.2,r:.85,name:'Collection Crew'},
  truck:{speed:14.4,turn:1.6,r:1.15,name:'Repo Truck'},
  copter:{speed:15.6,turn:3.2,r:1.3,name:'Repo Copter',flies:true},
 };
 const s=specs[kind];
 state.objects.push({type:'pursuer',kind,x:(Math.random()*2-1)*2.2,z,...s,caught:false});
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
 if(Math.random()<.045+heatLevel*.03)spawnPursuer(state,'nephew',z);
 if(heatLevel>=3 && Math.random()<.07+heatLevel*.02)spawnPursuer(state,'truck',z);
 if(heatLevel>=5 && Math.random()<.05)spawnPursuer(state,'copter',z);
 if(heatLevel>=4 && Math.random()<.08)spawnBreaker(state,z+2);
 else if(Math.random()<.28)spawnBreaker(state,z);
 if(Math.random()<.22)spawnCoin(state,z);
}

export function advance(state,dt,steer){
 if(state.dead||state.won)return [];
 const events=[];
 state.vx=mix(state.vx,steer*9.5,clamp(dt*6,0,1));
 state.x=clamp(state.x+state.vx*dt,-LANE,LANE);
 const pursued=state.objects.some(o=>o.type==='pursuer'&&!o.caught&&o.z>-6&&o.z<30);
 const inCooldown=state.objects.some(o=>o.type==='cooldown'&&Math.abs(o.z)<o.r*1.1&&Math.abs(o.x-state.x)<o.r);
 state.heatT+=dt;
 if(inCooldown)state.heat=Math.max(0,state.heat-dt*1.4);
 else if(pursued)state.heat=Math.min(5,state.heat+dt*.11);
 else state.heat=Math.max(0,state.heat-dt*.05);
 state.peakHeat=Math.max(state.peakHeat,state.heat);
 state.speed=mix(state.speed,11+state.heat*1.6,dt*.6);
 state.distance+=state.speed*dt;
 const earn=dt*(2+state.heat*1.5);state.coinsEarned+=earn;state.debt=Math.max(0,state.debt-earn);
 if(state.hit){state.caughtFlash=Math.max(0,state.caughtFlash-dt*2);if(state.caughtFlash<=0)state.hit=false;}

 for(const o of state.objects){
  o.z-=state.speed*dt;
  if(o.type==='pursuer'&&!o.caught){
   const toward=clamp((state.x-o.x)*o.turn,-o.turn,o.turn);
   o.x+=toward*dt;
   const closing=o.speed-state.speed;
   o.z+=closing*dt*.6;
   if(o.z>-1.6&&o.z<1.6&&Math.abs(o.x-state.x)<o.r+.55&&!state.hit){
    o.caught=true;state.hit=true;state.caughtFlash=1;
    const loss=Math.round(80+state.heat*40);
    state.debt=Math.min(state.debt+loss,99999);state.heat=Math.min(5,state.heat+1.4);
    events.push({kind:'caught',o,loss});
   }
  }
  if(o.type==='breaker'&&!o.broken&&Math.abs(o.z)<1.3&&Math.abs(o.x-state.x)<1.1){
   o.broken=true;
   for(const p of state.objects)if(p.type==='pursuer'&&!p.caught&&Math.abs(p.z-o.z)<4&&p.x>o.x-1.4&&p.x<o.x+1.4)p.z-=3.4+Math.random()*2;
   events.push({kind:'break',o});
  }
  if(o.type==='coin'&&!o.taken&&Math.abs(o.z)<1.2&&Math.abs(o.x-state.x)<.9){
   o.taken=true;state.debt=Math.max(0,state.debt-o.value);events.push({kind:'coin',o});
  }
 }
 state.objects=state.objects.filter(o=>o.z>-14&&!(o.type==='coin'&&o.taken)&&!(o.type==='breaker'&&o.broken&&o.z<-3));
 if(state.debt<=0){state.won=true;events.push({kind:'won'});}
 return events;
}
