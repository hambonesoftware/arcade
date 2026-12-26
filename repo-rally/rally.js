import {LAP,STREETS,GORE,routeLine} from './route.js';
import {payIn} from './pressure.js';
import {newRun,advance} from './core.js';

// The opening drive finds the first garage. Five timed legs bring you back to it.
const stops=STREETS.map(street=>({...street,gate:street.start+street.length/2}));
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
  const next={leg:save.leg+1,from:target.gate,debt:s.debt,heat:s.heat,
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
 const left=target.turn-s.distance;
 const side=target.side<0?'← LEFT':'RIGHT →';
 if(s.route===target.id&&left<-GORE)return 'GATE  '+Math.ceil(target.gate-s.distance)+' m';
 if(left<=30)return side+' NOW';
 return side+'  '+Math.ceil(left)+' m';
}
