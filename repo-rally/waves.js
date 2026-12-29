// The rhythm of a chase. The crew no longer leans on you at one steady pressure: a wave hits, the
// survivors drop back, there is a lull to catch your breath or slip away in, then the radio calls
// the next one. Each wave in a chase is harder than the last. Pure rules, no DOM.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const rnd=(a,b)=>a+Math.random()*(b-a);
export const WAVES={
 tail:{tactic:'hunt',label:'TAIL TEAM'},
 box:{tactic:'box',label:'BOX TEAM'},
 wall:{tactic:'wall',label:'ROLLING ROADBLOCK'},
 heavy:{tactic:'hunt',label:'HEAVY UNITS'},
 all:{tactic:'box',label:'EVERYBODY'},
};
const MENU=[['tail'],['tail'],['box','tail'],['wall','box'],['heavy','wall','box'],['all','heavy','wall']];
export const WARNING=3;                    // seconds between the radio call and the hit
export const lullFor=lvl=>11-lvl, strikeFor=lvl=>14+lvl*1.6;
// Who turns up at each Heat level. Later waves in one chase bring an extra car.
export function crewFor(lvl,n=1){
 const crew=lvl>=3?['nephew','nephew','nephew','truck']:lvl===2?['nephew','nephew','nephew']:['nephew','nephew'];
 return n>=3&&crew.length<4?[...crew,'nephew']:crew;
}
// A chase opens with its first wave already on you.
export function newWave(n=1){return {n,phase:'strike',t:13,name:'tail',send:1,wrecked:0};}
// Between waves the crew hangs back. Slow right down, though, and they are on you anyway.
export const restful=s=>s.mode==='pursuit'&&s.wave.phase!=='strike'&&s.speed>12;

// `active` is how many units are chasing right now.
export function runWave(s,dt,lvl,active,events){
 const w=s.wave;
 // nobody can call in the next one while they have lost sight of you
 if(w.phase!=='strike'&&s.lostT>.5)return;
 w.t-=dt;
 if(w.phase==='strike'){
  const cleared=!active&&w.wrecked>0&&w.send<=0;
  if(w.t>0&&!cleared)return;
  const bounty=Math.min(400,60*Math.max(1,lvl)+40*w.n)*(cleared?2:1);
  s.bounty+=bounty;s.nitro=Math.min(1,s.nitro+.25);
  w.phase='lull';w.t=(lullFor(lvl)+(cleared?4:0))*(s.parts?.scrambler?1.5:1);s.slotT=0;   // jammed radios are slow to regroup
  events.push({kind:'waveOver',n:w.n,bounty,cleared});
 }else if(w.t>0)return;
 else if(w.phase==='lull'){
  const menu=MENU[clamp(lvl,0,5)].filter((k,i,a)=>a.length<2||k!==w.name);
  w.phase='warn';w.t=WARNING;w.n++;w.name=menu[Math.floor(Math.random()*menu.length)];
  events.push({kind:'waveWarn',n:w.n,name:w.name,label:WAVES[w.name].label});
 }else{
  w.phase='strike';w.t=strikeFor(lvl);w.wrecked=0;
  w.send=Math.max(1,crewFor(lvl,w.n).length-active)+(lvl>=3?1:0);
  s.heat=Math.min(5,s.heat+.35);
  s.tactic=WAVES[w.name].tactic;s.tacticT=w.t;s.slotT=0;s.attackT=.8;s.reinforce=.2;
  // the set pieces come with the wave, a few seconds in
  s.roadblockT=Math.min(s.roadblockT,rnd(3,8));
  if(w.name==='heavy'||w.name==='all')s.bruiserT=Math.min(s.bruiserT,rnd(4,8));
  events.push({kind:'waveHit',n:w.n,name:w.name,label:WAVES[w.name].label});
 }
}
