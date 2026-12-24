// What makes a run urgent: a payment that is always due, and a crew that can take you at speed.
// Pure rules, no DOM and no sound. core.js calls in once a step; game.js and sound.js read the
// results to decide how frightening the screen and the music should be.
import {KART} from './vehicles.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

// ---------------------------------------------------------------- the payment
export const STRIKES=3;                    // busts before the car is impounded and the run is over
export const DUE={first:1500,step:250,most:3000,time:180,faster:5,least:150};
const WARN=[60,30,10];                     // seconds left when somebody mentions it
// The nth payment. Each one is a little bigger than the last and comes round a little sooner.
export function newDue(n=0,debt=Infinity){
 const total=Math.max(DUE.least,DUE.time-n*DUE.faster);
 return {n,amount:Math.ceil(Math.min(DUE.most,DUE.first+n*DUE.step,Math.max(1,debt))),paid:0,left:total,total,warned:0,ready:false};
}
export const interestOn=debt=>Math.round(clamp(debt*.1,300,1500)/10)*10;

// Runs the clock. Returns true if the payment was just missed.
export function runDue(s,dt,events){
 const d=s.due;d.left-=dt;
 while(d.warned<WARN.length&&d.left<=WARN[d.warned]){events.push({kind:'dueSoon',left:WARN[d.warned]});d.warned++;}
 // Bounty in hand only counts once you've got away with it, so say when there's enough to go for it.
 const enough=s.mode!=='patrol'&&d.paid+s.bounty>=d.amount;
 // The first time there is, a full tank goes with it: this is the moment to run.
 if(enough&&!d.ready){s.nitro=1;d.ready=true;events.push({kind:'dueReady',amount:d.amount});}
 if(!s.bounty)d.ready=false;
 if(d.left>0)return false;
 const interest=interestOn(s.debt);
 s.debt=Math.min(99999,s.debt+interest);s.heat=Math.min(5,Math.floor(s.heat)+1);s.missed++;
 // what you had already put towards it still counts
 s.due={...newDue(d.n,s.debt),paid:d.paid};
 events.push({kind:'overdue',interest,heat:Math.floor(s.heat)});
 return true;
}
// Bounty banked by escaping. Anything over the payment has already come off the debt, but it
// doesn't buy time: the next payment starts from nothing.
export function payIn(s,sum,events){
 const d=s.due;d.paid+=sum;
 if(d.paid<d.amount||s.debt<=0)return;
 const cleared=s.strikes>0;
 if(cleared)s.strikes--;
 s.payments++;
 events.push({kind:'paid',amount:d.amount,left:d.left,cleared});
 s.due=newDue(d.n+1,s.debt);
}

// ---------------------------------------------------------------- the squeeze
export const CLOSE_CALL=.7;                // how full the meter gets before breaking free is worth something
const COUNT=[.4,.6,.8];
// How fast the Busted meter fills. Stopping with anyone on you is the quick way to get caught,
// but from here on so is letting them crowd you: two or more units tight on the kart start to
// drag it down at any speed, faster with each unit, with one across your nose, and with Heat.
export function grip(s,cops,lvl){
 const tight=cops.filter(c=>!c.role&&!c.apart&&!c.wrecked&&Math.abs(c.z)<c.l+KART.l+1.8&&Math.abs(c.x-s.x)<c.w+KART.w+1.5);
 if(!tight.length)return {rate:0,how:null};
 if(s.speed<9)return {rate:(.15+.07*tight.length)*(s.speed<3?1.3:1),how:'stopped'};
 const shut=.1+.025*lvl;
 if(s.boxed)return {rate:shut,how:'boxed'};
 if(tight.length<2)return {rate:0,how:null};
 const nose=tight.some(c=>c.z>KART.l&&Math.abs(c.x-s.x)<c.w+KART.w);
 return {rate:Math.min(shut,(.01+.022*lvl)*Math.min(2,tight.length-1)+(nose?.01*lvl:0)),how:'swarmed'};
}
// Moves the meter and says what happened. Returns how you were caught, or null.
export function squeeze(s,cops,dt,lvl,events){
 const {rate,how}=grip(s,cops,lvl);
 s.bust=rate?Math.min(1,s.bust+rate*dt):Math.max(0,s.bust-.4*dt);
 if(how)s.how=how;
 if(s.bust>=1)return s.how;
 while(s.counted<COUNT.length&&s.bust>=COUNT[s.counted]){events.push({kind:'count',n:COUNT.length-s.counted});s.counted++;}
 s.bustPeak=Math.max(s.bustPeak,s.bust);
 if(s.bust<.25){
  if(s.bustPeak>=CLOSE_CALL){
   const bounty=100+lvl*50;
   s.bounty+=bounty;s.nitro=Math.min(1,s.nitro+.4);s.reinforce=Math.max(s.reinforce,5);
   events.push({kind:'closeCall',bounty});
  }
  s.bustPeak=s.bust;s.counted=0;
 }
 return null;
}
export function letGo(s){s.bust=0;s.bustPeak=0;s.counted=0;}

// ---------------------------------------------------------------- how it should feel
// 0 while you're fine, 1 when you're nearly caught.
// While they are searching for you it is the light on your car that does it.
export function dread(s,mode){
 if(mode!=='play')return 0;
 return s.mode==='pursuit'?clamp((s.bust-.2)/.55,0,1):s.mode==='cooldown'?clamp((s.noticed||0)*.9,0,1):0;
}
// A heartbeat that starts slow and hurries. Tick it with real seconds: `beat` is true on the frame
// a beat lands and `pulse` fades from 1 between beats, so the picture and the sound keep time.
export function makeHeart(){
 let wait=0,pulse=0;
 return function tick(dt,fear){
  pulse*=Math.exp(-5*dt);
  if(fear<=0){wait=0;return {beat:false,pulse};}
  wait-=dt;
  if(wait>0)return {beat:false,pulse};
  wait=Math.max(0,wait+60/(84+fear*62));pulse=1;
  return {beat:true,pulse};
 };
}
export const clockText=t=>{const n=Math.max(0,Math.ceil(t));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');};
