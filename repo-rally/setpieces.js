// Things that are about to shut. A gate that rolls across the road, and the drawbridge between the
// Docklands and the beach, which the crew raises when they are on your tail. Pure rules, no DOM.
import {HALF,LIMIT,BRIDGE,toBridge} from './route.js';
import {KART} from './vehicles.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

// ---------------------------------------------------------------- the gate
// Two arms close from the shoulders to the middle. `left` is the time until they meet, and they
// only start to move in the last `closing` seconds.
export function makeGate(z,left,closing,use){return {type:'gate',use,x:0,z,left,closing,smashed:0,passed:null};}
export const gapOf=g=>HALF*clamp(g.left/g.closing,0,1);      // half the width still open
const SQUEAK=2.2;                          // less than this and it was close
// Average speed (m/s) it takes to get through a gate that shuts on you mid-chase.
const PACE=[0,0,0,32,34,36];
export function closingGate(s,z,lvl){
 // shut far enough to stop a kart at 18% of the way from closed
 const left=z/PACE[clamp(lvl,3,5)]/.82;
 const g=makeGate(z,left,left,'chase');s.objects.push(g);return g;
}
export function runGates(s,dt,cops,events,hurt){
 for(const g of s.objects){
  if(g.type!=='gate')continue;
  if(g.use==='chase')g.left-=dt;
  const half=gapOf(g);
  for(const c of cops){
   const side=c.x>0?2:1;
   if(!c.apart&&Math.abs(c.z-g.z)<c.l+.2&&Math.abs(c.x)>half-c.w*.6&&!(g.smashed&side)){
    g.smashed|=side;c.speed*=.5;c.stun=.4;hurt(c,45);
   }
  }
  if(g.passed||g.z>KART.l+.2)continue;
  if(s.route){g.passed='street';continue;}       // slipped round it behind the buildings
  const side=s.x>0?2:1;
  if(Math.abs(s.x)<half-KART.w*.6||g.smashed&side){
   const tight=half<SQUEAK,bounty=tight?350:200;
   g.passed='gate';
   if(g.use==='chase'||tight){s.bounty+=bounty;events.push({kind:'gateThrough',tight,bounty,o:g});}
  }else{
   g.passed='smash';g.smashed|=side;
   s.speed*=.55;s.stun=Math.max(s.stun,.25);s.damage=Math.min(1,s.damage+.12);s.hit=true;s.caughtFlash=.8;
   events.push({kind:'gateSmash',o:g,side:side===2?1:-1});
  }
 }
}

// ---------------------------------------------------------------- the drawbridge
// Each leaf is hinged at its outer end and lifts by `lift` radians. Up to JUMP you can take it at
// speed and fly the gap; past TOO_STEEP it is a wall.
export const JUMP=.3,TOO_STEEP=.42;
const RUNUP=16;                            // slower than this and you would never clear the gap
const NEED=[0,0,31,33,35,37];              // average speed (m/s) it takes to get there in time
const GRAVITY=22;
export const bridgeOf=s=>s.objects.find(o=>o.type==='bridge');
// Height of the deck `past` metres beyond the middle of the bridge; null over the open gap.
export function deckAt(b,past){
 const L=BRIDGE.leaf,flat=L*Math.cos(b.lift),from=L-Math.abs(past);      // metres in from the hinge
 if(from<=0||b.lift<=0)return 0;
 return from>flat?null:Math.tan(b.lift)*from;
}
export const blocked=(b,speed=99)=>b.lift>TOO_STEEP||(b.lift>.06&&speed<RUNUP);
export function runBridge(s,dt,lvl,events){
 const b=bridgeOf(s);
 if(!b){
  const z=toBridge(s.distance);
  if(z<240&&z>-60)s.objects.push({type:'bridge',x:0,z,phase:'down',lift:0,left:0,total:0,t:0,used:false,cut:false});
  return;
 }
 if(b.phase==='down'){
  if(b.used||s.mode!=='pursuit'||lvl<2||b.z>230||b.z<170||s.objects.some(o=>(o.type==='gate'||o.type==='roadblock')&&o.z>0))return;
  b.used=true;b.phase='rising';b.total=b.left=(b.z-BRIDGE.leaf)/NEED[clamp(lvl,2,5)];
  events.push({kind:'bridgeUp',secs:b.left,o:b});
 }else if(b.phase==='rising'){
  b.left-=dt;
  b.lift=JUMP*clamp((1-b.left/b.total-.3)/.7,0,1);           // bells first, then it moves
  if(b.left<=0){b.phase='up';b.t=0;}
 }else if(b.phase==='up'){
  b.t+=dt;b.lift=Math.min(1.15,b.lift+dt*.28);
  if(b.t>8||b.waiting>1.2)b.phase='lowering';
 }else{
  b.lift=Math.max(0,b.lift-dt*.5);
  if(!b.lift)b.phase='down';
 }
}
// How far the kart may still go before a leaf it can't take. Infinity when nothing is in the way.
export function roomAhead(s){
 const b=bridgeOf(s);
 if(!b||s.air||!blocked(b,s.speed))return Infinity;
 const room=b.z-BRIDGE.leaf-KART.l-.8;
 return room>-.6?Math.max(0,room):Infinity;
}
// The same for anyone else. Cops brake for it; one that can't stop in time ends up on the line.
export function holdBack(s,car,dt){
 const b=bridgeOf(s);
 if(!b)return;
 if(!b.lift||car.route){car.y=0;return;}
 const past=car.z-b.z,line=-BRIDGE.leaf-car.l-1;
 if(b.lift>TOO_STEEP&&past<=line+.5&&!car.oncoming){
  const room=line-past;
  if(car.speed*car.speed/40>room)car.speed=Math.max(0,car.speed-26*dt);
  if(room<=.1){car.speed=0;car.held=true;}
  car.y=0;
 }else{const h=deckAt(b,past);car.y=h===null?Math.sin(b.lift)*BRIDGE.leaf:h;}
}
// Up the leaf, off the end and down again.
export function fly(s,dt,events){
 const b=bridgeOf(s),h=b?deckAt(b,-b.z):0;
 if(s.air){
  s.vy-=GRAVITY*dt;s.y+=s.vy*dt;
  const floor=h??0;
  if(s.y<=floor){s.y=floor;s.air=false;s.rise=0;events.push({kind:'landed',impact:Math.min(12,-s.vy)});s.vy=0;}
 }else if(h===null||s.y-h>.3){
  s.air=true;s.vy=Math.max(0,s.rise)*.8;
  const bounty=s.mode==='pursuit'?250:0;
  s.bounty+=bounty;events.push({kind:'jump',bounty});
 }else{s.rise=dt>0?(h-s.y)/dt:0;s.y=h;}
}
// Has it left any of the chase on the wrong side?
export function cutOff(s,cops,events){
 const b=bridgeOf(s);
 if(!b||b.cut||b.z>-BRIDGE.leaf||b.lift<=TOO_STEEP)return;
 const stuck=cops.filter(c=>!c.role&&c.z<b.z-BRIDGE.leaf);
 if(stuck.length){b.cut=true;events.push({kind:'bridgeCut',count:stuck.length});}
}
