import {advance,newRun} from './core.js';

// A private copy of the car on the flat opening straight. No traffic, weather
// or rewards from the player's run may affect comparisons.
export function measure(id,parts={}){
 const s=newRun(),input={};
 s.parts={...parts};s.spawns=false;s.speed=0;
 function drive(whileTrue){
  for(let i=0;i<480&&whileTrue();i++)advance(s,1/60,input);
 }
 switch(id){
 case 'gearbox':case 'engine':case 'exhaust':{
  const goal=id==='gearbox'?60:100;
  drive(()=>s.speed<goal/3.6);
  return ['0–'+goal+' km/h',s.time.toFixed(2)+' s'];
 }
 case 'turbo':
  s.speed=100/3.6;input.nitro=true;
  drive(()=>s.speed<150/3.6);
  return ['100–150 km/h',s.time.toFixed(2)+' s'];
 case 'nitro':
  input.nitro=true;
  drive(()=>s.nitro>.02);
  return ['Full boost',s.time.toFixed(2)+' s'];
 case 'brakes':
  s.speed=100/3.6;input.brake=true;
  drive(()=>s.speed>0);
  return ['100–0 km/h',s.distance.toFixed(1)+' m'];
 case 'aero':case 'tyres':case 'suspension':
  s.speed=25;input.steer=.7;
  if(id==='aero')input.wetness=1;
  drive(()=>s.time<.4-1e-9);
  if(id==='suspension')return ['Body roll',(Math.abs(s.roll)*180/Math.PI).toFixed(2)+'°'];
  return [id==='aero'?'Wet turn · 0.4 s':'Dry turn · 0.4 s',Math.abs(s.x).toFixed(2)+' m'];
 case 'runflat':return ['Spike slowdown',parts.runflat?'5 s':'16 s'];
 case 'blackout':return ['Evade time',(3.8/(parts.blackout?1.4:1)).toFixed(2)+' s'];
 case 'riptide':return ['Drift refill',parts.riptide?'16%/s':'8%/s'];
 case 'ram':return ['Ram force',parts.ram?'160%':'100%'];
 case 'scrambler':return ['Speed cameras',parts.scrambler?'Blocked':'Active'];
 }
}
