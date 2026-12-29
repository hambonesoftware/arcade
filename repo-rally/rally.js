import {LAP,STREETS,GORE,SLIP,routeLine} from './route.js';
import {payIn} from './pressure.js';
import {newRun,advance} from './core.js';
import {watched} from './manhunt.js';

// The opening drive finds the first garage. Five timed legs bring you back to it.
const stops=STREETS.map(street=>({...street,gate:street.start+street.length/2}));
export const parts=[
 {id:'engine',name:'Engine',gain:12,stat:'acceleration'},
 {id:'tyres',name:'Tyres',gain:8,stat:'steering grip'},
 {id:'nitro',name:'Nitro tank',gain:20,stat:'boost time'},
 {id:'brakes',name:'Brakes',gain:15,stat:'brake force'},
 {id:'suspension',name:'Suspension',gain:-15,stat:'body roll'},
 {id:'aero',name:'Body kit',gain:5,stat:'wet grip'},
 {id:'turbo',name:'Turbo',gain:10,stat:'boost thrust'},
 {id:'gearbox',name:'Gearbox',gain:8,stat:'launch thrust'},
 {id:'exhaust',name:'Exhaust',gain:6,stat:'high RPM thrust'}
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
// What the cottage costs in the rally, and what the island pays for reaching a hideout.
export const RALLY_DEBT=15000,PAY={leg:1000,fast:500,lap:1500,shut:500};
export function rallyStart(){
 return {leg:0,from:0,debt:RALLY_DEBT,elapsed:0,fast:0,heat:1};
}
// Word gets round. Every hideout you reach makes the crew a little hungrier, so by the second
// time round the island they come with nearly everything. A clean stop lets it cool, down to that.
export const COOL=.75;
export const heatAt=(leg,heat=1)=>Math.max(heat,leg?Math.min(3.6,1.8+.25*leg):1);
export function destination(save){
 const stop=stops[save.leg%stops.length];
 const offset=Math.floor(save.leg/stops.length)*LAP;
 const gate=stop.gate+offset;
 // Allow for the standing start and the corners on both ends.
 return {...stop,gate,turn:stop.start+offset,par:Math.ceil((gate-save.from)/32+3)};
}
// How long this leg has taken. A chase can run through several legs, so the leg has its own start.
export const legTime=s=>s.time-(s.rally.since||0);
export function depart(save,previous=null){
 const state=newRun({distance:save.from,debt:save.debt,heat:save.heat});
 state.parts=save.parts||{};
 if(previous){
  for(const key of ['due','strikes','payments','missed','banked','takedowns','busts','escapes','played'])state[key]=previous[key];
  state.peakHeat=Math.max(previous.peakHeat,state.heat);
 }
 state.rally={save,target:destination(save),result:null,since:0};
 if(save.leg){
  // They know which way you left. A little longer to get going again after a bust.
  state.sweepT=previous?.busted?14:6+Math.random()*5;
  state.route=stops[(save.leg-1)%stops.length].id;
  state.x=routeLine(state.route,state.distance);
  state.speed=0;
 }
 return state;
}

// Nobody can pull in with the crew watching: in a chase, or while a searchlight is on you.
export const tailed=s=>s.mode==='pursuit'||s.mode==='cooldown'&&watched(s,s.objects.filter(o=>o.type==='pursuer'));
export const signalColors={safe:'#69ffca',search:'#ffb632',blocked:'#ff4035'};
export function garageSignal(s){
 if(!s.rally)return 'safe';
 return tailed(s)?'blocked':s.mode==='cooldown'?'search':'safe';
}
// Back to the last hideout you reached, after a bust or a missed exit. The time you spent still counts.
export function goBack(s,heat=s.heat){
 const {save}=s.rally;
 return {...save,debt:s.debt,heat,elapsed:save.elapsed+(save.leg?legTime(s):0)};
}
const lapDone=save=>save.leg>0&&save.leg%stops.length===0;
// The save for the next leg, whether you stopped or were chased straight past.
function onward(s,fast,heat=s.heat){
 const {save,target}=s.rally,lap=lapDone(save),leg=save.leg+1;
 return {leg,from:target.gate,debt:s.debt,heat:heatAt(leg,heat),parts:s.parts,
  elapsed:save.leg&&!lap?save.elapsed+legTime(s):0,fast:lap?0:save.fast+Number(save.leg>0&&fast)};
}
// The crew is on you, so the hideout is no use: the race goes on to the next one with everybody
// still behind. What it would have paid rides on getting away.
function drivePast(s,events){
 const {save,target}=s.rally,lap=lapDone(save),lapTime=lap?save.elapsed+legTime(s):0;
 const bounty=(save.leg?PAY.shut:0)+(lap?PAY.lap:0),next=onward(s,false);
 s.bounty+=bounty;s.heat=next.heat;
 s.rally={save:next,target:destination(next),result:null,since:s.time};
 events.push({kind:'passed',name:target.hideout,next:s.rally.target.hideout,bounty,lap,lapTime});
}

export function driveLeg(s,dt,input){
 const {save,target,result}=s.rally;
 if(result)return [];
 const events=advance(s,dt,input);
 if(s.won||s.busted||s.distance<target.turn+GORE)return events;
 const inside=s.route===target.id;
 if(inside&&s.distance<target.gate)return events;
 // Driving by with somebody after you is part of the chase, whichever road you took. Only a
 // missed exit with nobody around sends you back.
 if(inside?tailed(s):s.mode!=='patrol'){drivePast(s,events);return events;}
 if(!inside)s.rally.result={missed:true,save:goBack(s)};
 else{
  const time=legTime(s),fast=time<=target.par,lap=lapDone(save),lapTime=lap?save.elapsed+time:0;
  // Slipping in while they search is an escape: it banks the bounty.
  const bonus=s.mode==='cooldown'?Math.round(s.bounty):0;
  if(s.mode==='cooldown')s.escapes++;
  s.mode='patrol';s.bounty=0;s.cordon=null;
  const prize=(save.leg?PAY.leg+(fast?PAY.fast:0):0)+(lap?PAY.lap:0)+bonus;
  const paid=Math.min(s.debt,prize);
  s.debt-=paid;
  s.banked+=paid;
  if(paid)payIn(s,paid,events);
  s.rally.result={save:onward(s,fast,s.heat-COOL),paid,bonus,fast,lap,lapTime,time};
 }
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
 const signal=garageSignal(s);
 if(signal==='blocked'){
  return {signal,phase:'escape',side:'straight',action:s.route===target.id?'Drive through':'Keep going',distance:''};
 }
 const locked=remaining<=-GORE&&s.route===target.id;
 const phase=locked?'gate':remaining<=SLIP?'exit':s.rally.preparing&&!s.route?'lane':'preview';
 const aligned=s.x*target.side>=3.6;
 const action=phase==='gate'?'To hideout':phase==='exit'?'Exit '+side:
  phase==='lane'?(aligned?'Keep ':'Move ')+side:(side==='left'?'Left':'Right')+' exit';
 const metres=locked?target.gate-s.distance:remaining;
 const step=metres>50?10:5;
 const distance=phase==='exit'?'NOW':metres>=1000?(metres/1000).toFixed(1)+' km':Math.max(1,Math.round(metres/step)*step)+' m';
 return {signal,phase,side,action,distance};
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
