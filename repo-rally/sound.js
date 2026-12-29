// Everything you hear. Music, stingers and one-shots are made in REAPER (tools/audio) and the
// engine, sirens, rotor, wind and tyres are synthesized here so they can follow the cars.
// Sound starts on the first key press or tap; the button and M switch it off, and that sticks.
import {newGearbox,shiftGears,REDLINE} from './drivetrain.js';
import {makeMusic} from './music.js';
import {clamp} from './core.js';
import {tunnelAt} from './route.js';
import {dread} from './pressure.js';
const FOLDER=new URL('./assets/audio/',import.meta.url), KEY='repo-rally-sound';
const LEVEL=.76;                 // the limiter below adds about 4 dB of its own
// Which one-shot goes with which game event: [name, volume].
export const HITS={
 crash:e=>[e.impact>9?'crash':'bump',clamp(.45+e.impact*.035,.5,1)],
 wall:e=>[e.impact>8?'crash':'bump',clamp(.35+e.impact*.04,.4,.95)],
 takedown:()=>['wreck',1],
 break:()=>['wreck',.9],
 pit:()=>['crash',.9],barrels:()=>['smash',1],camera:()=>['radioOff',1],boxin:()=>['alert',.8],pitTry:()=>['alert',.5],
 barrier:()=>['smash',.8],
 nearMiss:()=>['whoosh',.8],dodge:()=>['whoosh',1],
 spiked:()=>['pop',.8],
 coin:()=>['coin',.7],
 bypass:()=>['nitro',.7],
 waveWarn:()=>['alert',.75],waveHit:()=>['spotted',.6],waveOver:()=>['whoosh',.6],
 gateAhead:()=>['alert',.9],gateThrough:()=>['whoosh',1],gateSmash:()=>['smash',1],
 bridgeUp:()=>['alert',1],jump:()=>['nitro',1],landed:e=>['bump',clamp(.4+e.impact*.05,.5,1)],bridgeShut:e=>[e.impact>12?'crash':'bump',.8],
 dueSoon:e=>['alert',e.left>30?.5:.75],overdue:()=>['alert',1],paid:()=>['coin',1],closeCall:()=>['whoosh',1],
 roadblockAhead:()=>['alert',.6],bruiserAhead:()=>['alert',.8],
 spotted:()=>['spotted',.9],busted:()=>['busted',1],escaped:()=>['escaped',1],
};

const remember={get(){try{return localStorage.getItem(KEY);}catch{return null;}},set(v){try{localStorage.setItem(KEY,v);}catch{}}};

export function installSound(button){
 const Audio=window.AudioContext||window.webkitAudioContext;
 const touch=matchMedia('(pointer:coarse)').matches;
 let ctx,v,music,sprite,table,on=false,failed=false,held=false;
 const box=newGearbox();
 if(!Audio)button.hidden=true;

 function build(){
  ctx=new Audio();
  const gain=(value,to)=>{const g=ctx.createGain();g.gain.value=value;g.connect(to);return g;};
  const filter=(type,hz,q,to)=>{const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=hz;f.Q.value=q;f.connect(to);return f;};
  const osc=(shape,hz,to)=>{const o=ctx.createOscillator();if(typeof shape==='string')o.type=shape;else o.setPeriodicWave(shape);o.frequency.value=hz;o.connect(to);o.start();return o;};
  const pan=to=>{if(!ctx.createStereoPanner)return {node:to,pan:null};const p=ctx.createStereoPanner();p.connect(to);return {node:p,pan:p.pan};};
  const limiter=ctx.createDynamicsCompressor();
  limiter.threshold.value=-8;limiter.ratio.value=8;limiter.attack.value=.004;limiter.release.value=.18;limiter.connect(ctx.destination);
  const master=gain(0,limiter),duck=gain(1,master),tunes=gain(.85,duck),world=gain(1,master);
  // Tunnels: everything in the world also feeds a short, bright reverb.
  const room=ctx.createConvolver(),ir=ctx.createBuffer(2,ctx.sampleRate*1.3,ctx.sampleRate);
  for(let c=0;c<2;c++){const d=ir.getChannelData(c);let low=0;for(let i=0;i<d.length;i++){low+=(Math.random()*2-1-low)*.55;d[i]=low*Math.exp(-i/ctx.sampleRate/.3);}}
  room.buffer=ir;room.connect(gain(.8,master));
  const echo=gain(0,room);world.connect(echo);
  const noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),data=noise.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  const hiss=ctx.createBufferSource();hiss.buffer=noise;hiss.loop=true;hiss.start();

  // Engine: one oscillator per crank cycle, so the harmonics at 4, 8, 12... are the cylinders
  // firing and the ones between them are the uneven growl. Drive, then a throttle-led filter.
  const H=[0,.10,.28,.12,1,.10,.24,.09,.62,.07,.16,.06,.40,.05,.10,.04,.26,.03,.07,.03,.17,.02,.05,.02,.12,.02,.03,.01,.08];
  const wave=ctx.createPeriodicWave(new Float32Array(H.length),new Float32Array(H));
  const engine=gain(0,world),tone=filter('lowpass',900,.9,engine),drive=ctx.createWaveShaper(),body=gain(1.5,drive);
  const curve=new Float32Array(1025);for(let i=0;i<1025;i++){const x=i/512-1;curve[i]=Math.tanh(x*2.4+.18)-Math.tanh(.18);}
  drive.curve=curve;drive.connect(tone);
  const crank=osc(wave,12,body),crank2=osc(wave,12,gain(.55,body));crank2.detune.value=9;
  // A real engine is never perfectly steady: two slow, unrelated wobbles keep it from droning.
  for(const [rate,cents] of [[6.3,9],[1.7,14]]){const w=gain(cents,crank.detune);osc('sine',rate,w);w.connect(crank2.detune);}
  const intake=gain(0,world),intakeTone=filter('bandpass',700,1.1,intake);hiss.connect(intakeTone);
  const turbo=gain(0,world),whistle=osc('sine',2400,turbo);
  const wind=gain(0,world),windTone=filter('lowpass',400,.5,wind);hiss.connect(windTone);
  const shower=gain(0,world);hiss.connect(filter('highpass',2600,.4,shower));
  const screech=gain(0,world),screechTone=filter('bandpass',1700,7,screech);hiss.connect(screechTone);

  // Two sirens for the nearest cops. A slow sine sweeps the pitch, so it stays smooth at any frame rate.
  const sirens=[0,1].map(i=>{
   const side=pan(world),level=gain(0,side.node),horn=filter('bandpass',1150,.7,level);
   const tone=osc('square',980+i*70,horn),swing=gain(330,tone.frequency),lfo=osc('sine',.4,swing);
   return {level:level.gain,pan:side.pan,detune:tone.detune,rate:lfo.frequency};
  });
  const rotorSide=pan(world),rotor=gain(0,rotorSide.node),chop=gain(.5,rotor),rotorTone=filter('lowpass',420,.8,chop);
  hiss.connect(rotorTone);osc('sawtooth',11.5,gain(.5,chop.gain));

  v={out:master,tunes:tunes.gain,master:master.gain,duck:duck.gain,echo:echo.gain,world,engine:engine.gain,tone:tone.frequency,crank:crank.frequency,crank2:crank2.frequency,
   intake:intake.gain,intakeTone:intakeTone.frequency,turbo:turbo.gain,whistle:whistle.frequency,wind:wind.gain,windTone:windTone.frequency,shower:shower.gain,
   screech:screech.gain,screechTone:screechTone.frequency,sirens,rotor:rotor.gain,rotorPan:rotorSide.pan};
  loadFiles(tunes).catch(()=>{});            // no files (offline, blocked): the synth voices still play
 }
 async function loadFiles(tunes){
  const info=await (await fetch(new URL('audio.json',FOLDER))).json();
  table=info.effects;music=makeMusic(ctx,tunes,FOLDER,info.songs,touch?24000:32000);
  const data=await (await fetch(new URL('effects.mp3',FOLDER))).arrayBuffer();
  sprite=await new Promise((ok,no)=>{const p=ctx.decodeAudioData(data,ok,no);p?.then?.(ok,no);});
 }
 function hit(name,volume=1,delay=0){
  if(!sprite||!table[name])return;
  const src=ctx.createBufferSource(),g=ctx.createGain(),[at,len]=table[name];
  src.buffer=sprite;g.gain.value=volume*1.5;
  if(!/^(radio|coin|alert)/.test(name))src.playbackRate.value=/^(spotted|busted|escaped)$/.test(name)?1:.92+Math.random()*.16;
  src.connect(g).connect(v.world);src.start(ctx.currentTime+delay,at,len+.05);
 }

 // A heartbeat: a low thud and a softer one behind it. The upper partial is there for phone and
 // laptop speakers, which can't play the thud itself.
 function thud(at,volume){
  for(const [shape,hz,level] of [['sine',62,1],['triangle',124,.3]]){
   const o=ctx.createOscillator(),g=ctx.createGain();
   o.type=shape;o.frequency.setValueAtTime(hz*1.5,at);o.frequency.exponentialRampToValueAtTime(hz*.7,at+.12);
   g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(volume*level,at+.012);g.gain.exponentialRampToValueAtTime(.0001,at+.2);
   o.connect(g).connect(v.out);o.start(at);o.stop(at+.22);
  }
 }
 function heartbeat(fear){if(!on||!ctx||document.hidden)return;const t=ctx.currentTime+.01;thud(t,.35+fear*.5);thud(t+.17,.2+fear*.3);}
 // The last seconds of the payment clock.
 function tick(last){
  if(!on||!ctx||document.hidden)return;
  const t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();
  o.type='square';o.frequency.value=last?1480:1110;
  g.gain.setValueAtTime(.09,t);g.gain.exponentialRampToValueAtTime(.0001,t+(last?.16:.06));
  o.connect(g).connect(v.out);o.start(t);o.stop(t+.2);
 }

 // Filtered air wrench bursts and the shutter motor, through the game's master bus.
 function service(kind){
  if(!on||!ctx||held||document.hidden)return;
  const fit=kind!=='shutter',now=ctx.currentTime;
  for(const offset of kind==='try'?[.03]:fit?[.04,.12,.2,.65,.73,.81]:[0,.85]){
   const t=now+offset,d=fit?.06:offset?.16:.86;
   const o=ctx.createOscillator(),g=ctx.createGain();
   o.type=fit?'sawtooth':'triangle';
   o.frequency.setValueAtTime(fit?480:offset?137:86,t);
   o.frequency.exponentialRampToValueAtTime(fit?105:42,t+d);
   g.gain.setValueAtTime(.0001,t);
   g.gain.exponentialRampToValueAtTime(fit?.038:.11,t+.009);
   g.gain.exponentialRampToValueAtTime(.0001,t+d);
   o.connect(g).connect(v.out);o.start(t);o.stop(t+d);
  }
 }
 // --- switching on and off
 function show(){button.textContent=on?'Sound on':'Sound off';button.setAttribute('aria-pressed',String(on));}
 async function turn(next){
  if(failed)return;
  try{
   if(next){if(!ctx)build();if(!held)await ctx.resume();}
   on=next;show();
   v?.master.setTargetAtTime(on?LEVEL:0,ctx.currentTime,.05);
   if(!on){globalThis.speechSynthesis?.cancel();setTimeout(()=>{if(!on)ctx?.suspend();},300);}
  }catch{failed=true;button.textContent='No audio';button.disabled=true;}
 }
 const toggle=()=>{remember.set(on?'off':'on');turn(!on);};
 button.onclick=()=>{button.blur();toggle();};
 addEventListener('keydown',e=>{if(e.key.toLowerCase()==='m'&&!e.repeat&&!e.ctrlKey&&!e.metaKey)toggle();});
 // Browsers only allow sound after a key press or tap, so the first one starts it.
 if(Audio&&remember.get()!=='off'){
  const kinds=['keydown','pointerup','touchend'];
  const first=e=>{
   if(e.target===button||e.key?.toLowerCase()==='m'){done();return;}
   // not every browser counts every one of these as permission, so keep trying until it runs
   turn(true).then(()=>{if(on||failed)done();});
  };
  const done=()=>kinds.forEach(k=>removeEventListener(k,first,true));
  kinds.forEach(k=>addEventListener(k,first,true));
 }
 document.addEventListener('visibilitychange',()=>{
  if(!ctx||!on)return;
  if(document.hidden)ctx.suspend();else if(!held)ctx.resume();
 });
 // Everything stops where it is while the game is paused, and picks up from there.
 function hold(next){
  held=next;
  if(held)globalThis.speechSynthesis?.cancel();
  if(!ctx||!on)return;
  if(held)ctx.suspend();else if(!document.hidden)ctx.resume();
 }

 // --- the crew on the radio: squelch, voice where the device has one built in, squelch
 // Touch devices get the caption and the squelch only: speech on iOS can cut the game's own sound.
 let voice;
 function speak(line){
  if(!on||!ctx||document.hidden)return;
  hit('radioOn',.8);hit('radioOff',.7,line.secs);
  const t=ctx.currentTime;
  const synth=globalThis.speechSynthesis;
  if(touch||!synth)return;
  voice??=synth.getVoices().find(x=>x.localService&&/^en/i.test(x.lang));   // never a cloud voice
  if(!voice)return;
  v.duck.setTargetAtTime(.5,t,.08);v.duck.setTargetAtTime(1,t+line.secs,.3);
  const u=new SpeechSynthesisUtterance(line.text);
  u.voice=voice;u.rate=1.18;u.volume=.85;
  u.pitch={'THE BOSS':.7,DISPATCH:1.15,COPTER:.9}[line.who]??1;
  synth.cancel();synth.speak(u);
 }

 let wasBoost=false;
 function frame(s,mode,slow,dt,rain=0){
  const change=shiftGears(box,s.speed,dt,s.nitroOn);
  if(!on||!ctx||held||document.hidden)return box.gear;
  const t=ctx.currentTime,set=(p,x,k=.05)=>p?.setTargetAtTime(x,t,k);
  const live=mode==='play'?1:0,rev=box.rpm/REDLINE,tape=slow?.62:1;
  const fear=dread(s,mode);
  music?.update(s,mode,slow,fear);set(v.tunes,.85*(1-.72*fear),.15);
  const hz=box.rpm/120*tape;
  set(v.crank,hz,.02);set(v.crank2,hz,.02);
  set(v.engine,mode==='stop'&&!s.rally?.result?.missed ? .019:live*(.018+.075*box.load**1.5*(.5+.5*rev)+.05*s.boost),.04);
  set(v.tone,(240+rev*650+box.load**2*2600+s.boost*900)*tape,.04);
  set(v.intake,live*box.load**2*rev*.06);set(v.intakeTone,300+rev*1300);
  set(v.turbo,live*s.boost*.012);set(v.whistle,(2100+rev*2600)*tape);
  if(change>0&&s.nitroOn)hit('pop',.16);               // blow-off between gears on nitro
  if(s.nitroOn&&!wasBoost&&s.boost<.3)hit('nitro',.75);
  wasBoost=s.nitroOn;
  set(v.windTone,300+s.speed*32);set(v.wind,live*(s.speed/45)**2*.2);
  set(v.shower,rain*(tunnelAt(s.distance)?.012:.05),.4);
  const slip=s.speed>12?Math.max(s.slide,Math.abs(s.fish)):0;
  set(v.screech,live*(slip*.42+(s.scrape?.26:0)));set(v.screechTone,1500+slip*500+Math.sin(t*23)*120);
  set(v.echo,tunnelAt(s.distance)?.55:0,.15);
  // sirens: nearer is louder and faster, and the pitch bends with the closing speed
  const cops=live?s.objects.filter(o=>o.type==='pursuer'&&!o.wrecked&&o.role!=='patrol'&&o.role!=='parked'&&o.role!=='ambush'&&o.role!=='off'):[];
  // a siren behind the buildings sounds as if it were much further off
  const far=o=>Math.abs(o.z)+(o.apart?18:0),ground=cops.filter(o=>!o.flies).sort((a,b)=>far(a)-far(b));
  v.sirens.forEach((x,i)=>{
   const o=ground[i],d=o?Math.hypot(far(o),(o.u-s.u)*2):99;
   set(x.level,o?.12/(1+(d/11)**2)+.012*clamp(1-d/75,0,1):0,.12);
   if(!o)return;
   set(x.pan,clamp((o.x-s.x)*.3,-.8,.8),.1);
   set(x.rate,d<13?3.1+i*.35:.42+i*.07,.1);
   set(x.detune,clamp((s.speed-o.speed)*Math.sign(o.z),-30,30)*5,.1);
  });
  const air=cops.find(o=>o.flies);
  set(v.rotor,air?.5/(1+(air.z/16)**2)*(tunnelAt(s.distance)?.25:1):0,.2);
  if(air)set(v.rotorPan,clamp((air.x-s.x)*.2,-.6,.6),.2);
  return box.gear;
 }
 return {
  frame,speak,heartbeat,tick,hold,service,
  event(e){const h=on&&HITS[e.kind]?.(e);if(h)hit(h[0],h[1]);},
  get debug(){return {on,state:ctx?.state,song:music?.name||null,sprite:!!sprite,gear:box.gear,rpm:box.rpm,ctx,v};},
 };
}
