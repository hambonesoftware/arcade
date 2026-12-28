import {LAP,STREETS,GORE,SLIP,routeLine} from './route.js';
import {payIn} from './pressure.js';
import {newRun,advance} from './core.js';

// The opening drive finds the first garage. Five timed legs bring you back to it.
const stops=STREETS.map(street=>({...street,gate:street.start+street.length/2}));
export const parts=[
 {id:'engine',name:'Engine',gain:'+12% acceleration'},
 {id:'tyres',name:'Tyres',gain:'+8% steering grip'},
 {id:'nitro',name:'Nitro tank',gain:'+20% boost duration'},
 {id:'brakes',name:'Brakes',gain:'+15% braking force'}
];
export function installPart(s,id){
 const result=s.rally?.result;
 if(!result||result.missed||result.installed||!parts.some(p=>p.id===id))return false;
 const level=s.parts[id]||0;
 if(level>=3)return false;
 result.installed=id;
 result.save.parts=s.parts={...s.parts,[id]:level+1};
 return true;
}
export function rallyStart(){
 return {leg:0,from:0,debt:9000,elapsed:0,fast:0,heat:1};
}
export function destination(save){
 const stop=stops[save.leg%stops.length];
 const offset=Math.floor(save.leg/stops.length)*LAP;
 const gate=stop.gate+offset;
 // Allow for the standing start and the corners on both ends.
 return {...stop,gate,turn:stop.start+offset,par:Math.ceil((gate-save.from)/32+3)};
}
export function depart(save,previous=null){
 const state=newRun({distance:save.from,debt:save.debt});
 state.parts=save.parts||{};
 if(previous){
  for(const key of ['due','strikes','payments','missed','banked','takedowns','busts','escapes'])state[key]=previous[key];
 }
 state.heat=state.peakHeat=save.heat;
 state.rally={save,target:destination(save),result:null};
 if(save.leg){
  state.route=stops[(save.leg-1)%stops.length].id;
  state.x=routeLine(state.route,state.distance);
  state.speed=0;
 }
 return state;
}

export function driveLeg(s,dt,input){
 const {save,target,result}=s.rally;
 if(result)return [];
 const events=advance(s,dt,input);
 if(s.won||s.busted)return events;
 if(s.distance<target.turn+GORE)return events;
 if(s.route!==target.id){
  s.rally.result={missed:true,save:{...save,debt:s.debt}};
 }else if(s.distance>=target.gate){
  const fast=s.time<=target.par;
  const lap=save.leg>0&&save.leg%stops.length===0;
  // Never cash an unescaped bounty by leading the crew straight to the door.
  const bonus=s.mode==='cooldown'?Math.round(s.bounty):0;
  const prize=(save.leg?1000+(fast?500:0):0)+(lap?1500:0)+bonus;
  const paid=Math.min(s.debt,prize);
  s.debt-=paid;
  s.banked+=paid;
  if(paid)payIn(s,paid,events);
  const next={leg:save.leg+1,from:target.gate,debt:s.debt,heat:s.heat,parts:s.parts,
   elapsed:(save.leg&&!lap?save.elapsed+s.time:0),fast:lap?0:save.fast+Number(save.leg>0&&fast)};
  s.rally.result={save:next,paid,fast,lap};
 }else return events;
 s.speed=s.vx=s.yawRate=s.roll=s.pitch=s.heading=s.boost=0;
 s.nitroOn=false;
 if(!s.debt){s.won=true;events.push({kind:'won'});}
 else events.push({kind:'stop'});
 return events;
}

export function routeHint(s){
 const {target}=s.rally;
 const remaining=target.turn-s.distance,side=target.side<0?'left':'right';
 // Keep each cue once reached, even if the driver brakes or hits traffic.
 const prepare=Math.max(165,s.speed*5.5);
 if(remaining<=prepare)s.rally.preparing=true;
 const locked=remaining<=-GORE&&s.route===target.id;
 const phase=locked?'gate':remaining<=SLIP?'exit':s.rally.preparing&&!s.route?'lane':'preview';
 const aligned=s.x*target.side>=3.6;
 const action=phase==='gate'?'To hideout':phase==='exit'?'Exit '+side:
  phase==='lane'?(aligned?'Keep ':'Move ')+side:(side==='left'?'Left':'Right')+' exit';
 const metres=locked?target.gate-s.distance:remaining;
 const step=metres>50?10:5;
 const distance=phase==='exit'?'NOW':Math.max(1,Math.round(metres/step)*step)+' m';
 return {phase,side,action,distance};
}

// Follow the outside through lane, then the widening slip and the actual fork.
export function guideX(target,d){
 const t=d-target.turn;
 const ease=u=>u*u*(3-2*u);
 if(t<-SLIP)return target.side*4.2;
 if(t<0)return target.side*(4.2+2.5*ease((t+SLIP)/SLIP));
 const line=routeLine(target.id,d);
 return t>=GORE?line:line+target.side*(6.7-Math.abs(routeLine(target.id,target.turn)))*(1-ease(t/GORE));
}
