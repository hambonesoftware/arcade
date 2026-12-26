// Plays the REAPER-made loops (tools/audio). Each pursuit song is two stems in step: BASE always
// plays and HEAT comes up as the crew escalates.
import {clamp} from './core.js';
export const CHASES=['past-due','repo-crew'], CRUISE='easy-payments';
// What should be playing: which kind of song, how loud its heat stem is, and whether the whole
// thing is held back behind a low-pass (you've slipped away, but they're still looking).
export function musicFor(state,mode){
 if(mode==='busted')return {song:null,heat:0,muffled:false};
 if(mode==='won'||state.won||state.mode==='patrol')return {song:'cruise',heat:0,muffled:false};
 const t=clamp((state.heat-1.4)/1.2,0,1)*(state.calm?.45:1);       // it eases off with them between waves
 return {song:'chase',heat:state.mode==='pursuit'?t*t*(3-2*t):0,muffled:state.mode==='cooldown'};
}
export function makeMusic(ctx,out,folder,songs,rate){
 const cache=new Map();
 let playing=null,want=null,chase=Math.floor(Math.random()*CHASES.length),slowed=false;
 const nameOf=kind=>kind==='chase'?CHASES[chase]:kind==='cruise'?CRUISE:null;
 // Decoding at a reduced rate keeps a song near 10 MB per stem in memory instead of 20.
 async function decode(name,stem){
  const file=await fetch(new URL(`${name}-${stem}.mp3`,folder));
  if(!file.ok)throw new Error(name+' '+file.status);
  const data=await file.arrayBuffer(),offline=new OfflineAudioContext(2,1,rate);
  return new Promise((ok,no)=>{const p=offline.decodeAudioData(data,ok,no);p?.then?.(ok,no);});
 }
 function load(name){
  if(!cache.has(name)){
   const job=Promise.all(songs[name].stems.map(s=>decode(name,s))).then(b=>job.ready=b);
   job.catch(()=>cache.delete(name));cache.set(name,job);
  }
  return cache.get(name);
 }
 function start(name,buffers,fade){
  const meta=songs[name],at=ctx.currentTime+.04;
  const gain=ctx.createGain(),filter=ctx.createBiquadFilter();
  filter.type='lowpass';filter.frequency.value=20000;filter.Q.value=.3;
  gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(1,at+fade);
  filter.connect(gain).connect(out);
  const stems=buffers.map((buffer,i)=>{
   const src=ctx.createBufferSource(),level=ctx.createGain();
   src.buffer=buffer;src.loop=true;src.loopStart=meta.lead;src.loopEnd=meta.lead+meta.length;
   level.gain.value=i?0:1;
   src.connect(level).connect(filter);src.start(at,meta.lead);
   return {src,level:level.gain};
  });
  return {name,gain:gain.gain,cutoff:filter.frequency,stems};
 }
 function stop(song,fade){
  const t=ctx.currentTime;
  song.gain.cancelScheduledValues(t);song.gain.setTargetAtTime(0,t,fade/3);
  for(const s of song.stems)s.src.stop(t+fade*1.6);
 }
 return {
  get name(){return playing?.name||null;},
  update(state,mode,slow,fear=0){
   const now=musicFor(state,mode),t=ctx.currentTime;
   if(now.song!==want){
    // leaving a chase for good queues up the other song for the next one
    if(want==='chase')chase=(chase+1)%CHASES.length;
    if(playing){stop(playing,now.song==='chase'?.35:now.song?1.6:.25);playing=null;}
    want=now.song;
    // keep only what is needed next, so a phone never holds all three songs
    const keep=new Set([CRUISE,CHASES[chase]]);
    for(const k of [...cache.keys()])if(!keep.has(k))cache.delete(k);
   }
   const name=nameOf(want);
   if(name&&!playing){
    const ready=load(name).ready;
    if(ready)playing=start(name,ready,want==='chase'?.03:.8);
   }else if(playing)load(want==='chase'?CRUISE:CHASES[chase]);     // fetch the next one early
   if(!playing)return;
   if(playing.stems[1])playing.stems[1].level.setTargetAtTime(now.heat,t,.6);
   playing.cutoff.setTargetAtTime(slow?650:now.muffled?520:20000*Math.pow(.013,fear),t,slow?.04:.25);
   if(slow!==slowed){slowed=slow;for(const s of playing.stems)s.src.playbackRate.setTargetAtTime(slow?.72:1,t,.07);}
  },
 };
}
