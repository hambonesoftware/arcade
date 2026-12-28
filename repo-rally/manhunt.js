// Getting away. Losing them is only the start: the crew stays out with searchlights, and a cordon
// is closing across the road ahead. Get past it before it shuts, or hide, and they give up. Get
// caught in a light, or arrive too late, and it all starts again. Pure rules, no DOM.
import {nextPlain} from './route.js';
import {KART,LANES} from './vehicles.js';
import {makeGate} from './setpieces.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
// How far off the cordon is, and how long until it shuts, at each Heat level. Gas alone (34 m/s)
// makes the first four if you don't lose time dodging; at Heat 5 you need nitro or a hideout.
export const SEAL=[null,[420,21],[470,20.5],[520,19],[570,18],[620,17.5]];
export const CLOSING=5;                    // the last seconds, when the gate is rolling across
// The searchlight: how far it reaches, how far it swings either way and how fast.
export const BEAM={reach:24,swing:.13,rate:1.5,near:.7,spread:.07};
export const NOTICE=.5;                    // seconds in the light before they are sure
export const beamAim=(s,c)=>BEAM.swing*Math.sin(s.time*BEAM.rate+(c.phase||0));
export function inBeam(s,c){
 if(c.role!=='search'||c.apart||c.wrecked||c.wait>0)return false;
 const far=-c.z-c.l;                       // from its nose to the kart
 return far>0&&far<BEAM.reach&&Math.abs((c.u??c.x)+Math.tan(beamAim(s,c))*far-s.u)<BEAM.near+far*BEAM.spread+KART.w*.4;
}

// Somebody would see you duck out of sight: a light is on you, or a cruiser is right there.
export const watched=(s,cops)=>cops.some(c=>c.role==='search'&&!c.apart&&!c.wrecked&&(inBeam(s,c)||Math.abs(c.z)<16));

// They have lost you. Everyone who was after you starts looking instead, one lane each.
export function startManhunt(s,lvl){
 const [far,time]=SEAL[clamp(lvl,1,5)],at=nextPlain(s.distance+far,12);
 s.mode='cooldown';s.cool=0;s.evade=0;s.noticed=0;s.hideNow=false;
 s.cordon={from:s.distance,at,left:time*(at-s.distance)/far,gate:null};
 s.nextCool=s.distance+far*(.3+Math.random()*.15);           // and somewhere to hide on the way
 const lanes=[...LANES].sort(()=>Math.random()-.5),busy=1+(lvl>>1);
 let n=0;
 for(const c of s.objects){
  if(c.type!=='pursuer'||c.wrecked||c.oncoming||c.role==='parked')continue;
  if(c.flies){c.fuel=0;continue;}
  // the first few come through one after another; the rest drop back out of it
  Object.assign(c,{role:'search',slot:null,act:null,lane:lanes[n%4],phase:Math.random()*6,wait:n<busy?1.5+n*4:99});n++;
 }
}
// One step of it. Returns null while it goes on, or how it ended:
// {out} got away, {found} seen by a unit, {sealed} too late. `s.hidden` is set by reaching a hideout.
export function runManhunt(s,dt,cops){
 const c=s.cordon;
 if(s.hidden)return {out:'hidden'};
 c.left-=dt;s.cool=clamp((s.distance-c.from)/(c.at-c.from),0,1);
 let lit=null;
 for(const u of cops)if(inBeam(s,u))lit=u;
 s.noticed=clamp(s.noticed+(lit?dt/NOTICE:-dt*.8),0,1);
 if(s.noticed>=1)return {found:lit,cause:'found'};
 if(!c.gate&&c.at-s.distance<150){c.gate=makeGate(c.at-s.distance,c.left,CLOSING,'cordon');s.objects.push(c.gate);}
 if(c.gate)c.gate.left=c.left;
 if(c.gate?.passed)return c.gate.passed==='smash'?{found:null,cause:'smashed'}:{out:c.gate.passed};
 if(s.distance>=c.at+2)return {out:s.route?'street':'gate'};
 return c.left<=0?{sealed:true}:null;
}
