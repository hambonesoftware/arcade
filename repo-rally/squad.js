// How the repo crew hunts. Positions across the road are measured from the centre line of the road
// the kart is on (`u`), so the same plans work on the main road and down a side street.
// Ground units share one plan: the squad picks a tactic, hands every
// unit a slot around the kart, and lets them attack one or two at a time. Each unit then plans
// its own line through traffic, wrecks and roadblocks to hold that slot.
import {LIMIT, STREET_LIMIT, GORE, streetAt, routeLine} from './route.js';
import {KART} from './vehicles.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const mix=(a,b,t)=>a+(b-a)*t;
const rnd=(a,b)=>a+Math.random()*(b-a);

// hunt: one on the bumper, one on the rear quarter looking for a PIT, the rest alongside.
// box:  one in front, one each side, one behind, then squeeze and slow down.
// wall: a rolling roadblock, two abreast ahead, with a unit on the bumper.
const PLANS={
 hunt:[['tail'],['tail','quarter'],['tail','quarter','side'],['tail','quarter','side','front']],
 box:[['tail'],['tail','side'],['front','side','tail'],['front','left','right','tail']],
 wall:[['tail'],['tail','quarter'],['frontL','frontR','tail'],['frontL','frontR','tail','quarter']],
 // file: a side street is only wide enough to follow you nose to tail
 file:[['tail'],['tail','tail2'],['tail','tail2','tail3'],['tail','tail2','tail3','tail4']],
};
const roomFor=(s,side,car)=>s.half-(s.u*side)>car.w*2+.35;
// Which side of the kart has more road on it.
export const openSide=s=>s.u>0?-1:1;
// Where something is across the road the kart is on, as of right now.
const across=(s,c)=>c.x-routeLine(s.route,s.distance+c.z);

// Where a slot is: x across the kart's road and z ahead of the kart.
export function slotSpot(s,slot,car){
 const rest=s.calm?8:0;                    // between waves they give you room
 const L=s.half,lead=clamp(s.u+s.vx*.3,-L,L),beside=car.w+KART.w,open=openSide(s);
 const bumper=car.l+KART.l;
 const side=slot==='left'?-1:slot==='right'?1:open;
 switch(slot){
  case 'tail':return {x:lead,z:-bumper-1.5-rest};
  case 'tail2':return {x:lead*.5+(rest&&!s.route?2.4:0),z:-bumper-6.5-rest};
  case 'tail3':return {x:rest&&!s.route?-2.8:0,z:-bumper-12-rest};
  case 'tail4':return {x:0,z:-bumper-17.5-rest};
  case 'quarter':return {x:s.u+car.side*(beside+.45),z:-KART.l-car.l*.42,side:car.side};
  case 'side':case 'left':case 'right':return {x:s.u+side*(beside+.5),z:.15,side};
  case 'frontL':return {x:clamp(s.u-1.45,-L,L-2.9),z:bumper+5.5};
  case 'frontR':return {x:clamp(s.u+1.45,-L+2.9,L),z:bumper+5.5};
  default:return {x:lead,z:bumper+4.5};
 }
}
function permute(a){return a.length<2?[a]:a.flatMap((x,i)=>permute([...a.slice(0,i),...a.slice(i+1)]).map(p=>[x,...p]));}

// Hand out slots so the crew as a whole has the least distance to cover, and a unit keeps the
// slot it already has unless swapping clearly helps.
export function assignSlots(s,cops){
 const units=cops.filter(c=>!c.role&&!c.apart).slice(0,4);
 if(!units.length)return;
 let slots=PLANS[s.route||s.calm?'file':s.tactic][units.length-1];
 // no room between the kart and the barrier: the barrier does that unit's job
 slots=slots.map(k=>k==='left'&&!roomFor(s,-1,units[0])||k==='right'&&!roomFor(s,1,units[0])?'quarter':k);
 let best=null,low=1e9;
 for(const order of permute(slots)){
  let cost=0;
  units.forEach((c,i)=>{
   const p=slotSpot(s,order[i],c);
   cost+=Math.abs(p.z-c.z)+Math.abs(p.x-across(s,c))*1.4-(c.slot===order[i]?4:0)+(order[i].startsWith('front')&&c.z<0&&c.kind==='truck'?20:0);
  });
  if(cost<low){low=cost;best=order;}
 }
 units.forEach((c,i)=>{
  if(c.slot!==best[i]){c.slot=best[i];c.act=null;}
  if(c.slot==='quarter'&&(!c.act)&&!roomFor(s,c.side,c))c.side=openSide(s);
 });
}
function inSlot(s,c,tz=1.5,tx=.9){
 const p=slotSpot(s,c.slot,c);return Math.abs(p.z-c.z)<tz&&Math.abs(p.x-across(s,c))<tx;
}
// Is the kart shut in: someone in front, and a unit or a barrier on both sides?
export function boxedIn(s,cops){
 if(s.route)return false;
 const near=cops.filter(c=>!c.role&&!c.wrecked&&!c.apart);
 const front=near.some(c=>c.z>1.5&&c.z<c.l+KART.l+6&&Math.abs(c.x-s.x)<c.w+KART.w);
 const shut=side=>s.x*side>LIMIT-1.7||near.some(c=>Math.abs(c.z)<2.4&&(c.x-s.x)*side>.8&&(c.x-s.x)*side<c.w+KART.w+1.3);
 return front&&shut(-1)&&shut(1);
}

// Called once a step before the units drive.
export function runSquad(s,cops,dt,lvl,events){
 s.tacticT-=dt;s.slotT-=dt;s.attackT-=dt;s.pitT-=dt;
 const free=cops.filter(c=>!c.role&&!c.apart);
 if(s.tacticT<=0){
  s.tacticT=rnd(9,14);
  const was=s.tactic,options=free.length<3?['hunt','box']:lvl>=3?['hunt','box','box','wall']:['hunt','box'];
  s.tactic=options[Math.floor(Math.random()*options.length)];
  if(s.tactic!==was&&s.tactic!=='hunt'&&free.length>=3)events.push({kind:'tactic',name:s.tactic});
  s.slotT=0;
 }
 if(s.slotT<=0){s.slotT=.5;assignSlots(s,cops);}
 // A lull: nobody attacks. They sit back and wait for the call.
 if(s.calm){s.boxed=false;s.attackT=Math.max(s.attackT,.8);for(const c of free)c.act=null;return;}
 const boxed=s.tactic!=='hunt'&&boxedIn(s,cops);
 if(boxed&&!s.boxed)events.push({kind:'boxin'});
 s.boxed=boxed;
 // While you're shut in they just hold you there: a ram from behind would only push you out.
 if(boxed){s.tacticT=Math.max(s.tacticT,3);s.attackT=Math.max(s.attackT,.8);return;}
 // Pick the next attacker. Higher heat means less rest between hits, and from Heat 3 two at once.
 const busy=free.filter(c=>c.act).length;
 if(s.attackT>0||busy>=(lvl>=3?2:1)||s.stun>0)return;
 const ready=free.filter(c=>!c.act&&c.stun<=0&&c.slot&&inSlot(s,c));
 if(!ready.length)return;
 const c=ready[Math.floor(Math.random()*ready.length)];
 if(c.slot.startsWith('tail')){if(c.slot!=='tail')return;begin(c,'ram',1);}
 else if(c.slot==='quarter'){
  if(lvl>=2&&s.pitT<=0&&s.speed>18){begin(c,'pit',1.35);s.pitT=11-lvl;events.push({kind:'pitTry',o:c});}
  else begin(c,'shove',.7);
 }else if(c.slot.startsWith('front'))begin(c,'brake',.75);
 else begin(c,'shove',.7);
 s.attackT=mix(3,1.1,lvl/5)*rnd(.8,1.3);
}
function begin(c,act,time){c.act=act;c.actT=time;c.windup=act==='pit'?.5:0;}

// Everything ahead of a unit that it shouldn't hit.
function hazards(s,car){
 return s.objects.filter(o=>o!==car&&!o.flies&&(o.route||0)===car.route&&o.z>car.z-1&&o.z<car.z+75&&(
  o.type==='traffic'||o.type==='blockvan'||o.type==='pursuer'||(o.type==='spikes')||(o.type==='barrier'&&!o.broken)||(o.type==='breaker'&&o.fall>.25)));
}
// Score a spread of lines across the road and take the cheapest. Returns the line and, if even
// that one is blocked, what it runs into.
export function planLine(s,car,tx,horizon){
 const at=s.distance+car.z,line=z=>routeLine(car.route,s.distance+z);
 const lim=(car.route?STREET_LIMIT:LIMIT)+KART.w-car.w,list=hazards(s,car),me=car.x-line(car.z);
 // the mouth of a turn-off it means to take counts as road too
 const here=!car.route&&car.follow&&streetAt(at),mouth=here&&!here.split&&here.t<GORE?here.street.side:0;
 const from=mouth<0?-lim-3:-lim,to=mouth>0?lim+3:lim;
 let best=tx,low=1e9,into=null;
 const score=x=>{
  let cost=Math.abs(x-tx)+Math.abs(x-me)*.3,hit=null,worst=0;
  for(const o of list){
   const closing=car.speed-(o.speed||0);
   if(closing<1.5)continue;
   const gap=o.z-car.z-(o.l||.5)-car.l,time=Math.max(0,gap)/closing;
   if(time>horizon||gap<-.6)continue;
   const wide=o.type==='breaker'?o.reach:0;
   const oo=o.x-line(o.z),ox=wide?oo-Math.sign(oo)*wide*.5:oo+(o.vx||0)*Math.min(time,.7);
   const over=(wide?wide*.5:o.w||.95)+car.w+.4-Math.abs(x-ox);
   if(over<=0)continue;
   const c=(o.type==='spikes'?18:28)*(1.25-time/horizon)+over*8;
   cost+=c;if(c>worst){worst=c;hit=o;}
  }
  return [cost,hit];
 };
 for(let i=-1;i<=14;i++){
  const x=i<0?clamp(tx,from,to):from+i/14*(to-from),[c,hit]=score(x);
  if(c<low){low=c;best=x;into=hit;}
 }
 return {x:best,into};
}

// Should a unit take the turn-off you just took? Only if it's behind you and close enough to see
// you go; anyone level with you or ahead has already missed it.
function follows(s,car){
 const here=streetAt(s.distance+car.z);
 if(!here||here.split||here.t>=GORE)return false;
 return s.route===here.street.id&&car.z<1&&car.z>-45;
}
export function driveUnit(s,car,dt,lvl){
 car.stun=Math.max(0,car.stun-dt);car.tires=Math.max(0,car.tires-dt);
 const bumper=car.l+KART.l;
 // everything below works across the unit's own road; `me` is where it is on it
 const mine=routeLine(car.route,s.distance+car.z),me=car.x-mine;
 let tx=s.u,vt=null,tz=0,horizon=car.kind==='truck'?1.35:1.75;
 if(car.role==='patrol'){tx=me;vt=15;}
 else if(car.role==='parked'){tx=me;vt=0;}
 else if(car.role==='search'){
  // each waits its turn, then comes through slowly enough for its light to sweep the road
  car.wait=Math.max(0,(car.wait||0)-dt);tx=car.lane;vt=s.speed+(car.wait>0?-1:car.z<-24?9:5);
 }else if(car.role==='off'){tx=me;vt=13;}            // called off, going home
 else if(car.role==='charge'){
  // charges down your lane, committing once it's close
  tx=car.z>18&&!car.apart?s.x:me;vt=-16;
 }else if(car.role==='ambush'){
  // parked on the shoulder until you're nearly on it, then it pulls out in front
  tx=me;vt=0;
  if(car.z<62&&!s.route){car.role=null;car.slot='front';car.rush=3.5;}
 }else if(car.apart){
  // Out of sight behind the buildings. On the main road it races to where the street comes out
  // and waits across the outer lane; on the street, having been fooled, it just drives through.
  car.act=null;car.follow=false;
  const street=streetAt(s.distance)?.street;
  if(car.route)tx=0;else{tx=street?street.side*3.4:0;tz=15;}
 }else{
  const spot=slotSpot(s,car.slot||'tail',car);
  tx=spot.x;tz=spot.z;
  // getting to the front means going round the kart, not through it
  if(tz>bumper&&car.z<bumper+.8&&!car.act){
   const du=across(s,car)-s.u,way=Math.abs(du)>.6?Math.sign(du):openSide(s);
   tx=s.u+(roomFor(s,way,car)?way:-way)*(car.w+KART.w+.55);
  }else if(s.calm&&car.z>-bumper+.8){
   // dropping back past the kart: get out of its lane before slowing down
   const du=across(s,car)-s.u,way=Math.abs(du)>.6?Math.sign(du):openSide(s),clear=Math.abs(du)>car.w+KART.w+.2;
   tx=s.u+(roomFor(s,way,car)?way:-way)*(car.w+KART.w+.55);
   if(!clear&&car.z>0)vt=s.speed+1;
  }
  if(car.act){
   car.actT-=dt;car.windup=Math.max(0,car.windup-dt);
   if(car.act==='ram'){tx=s.u+s.vx*.15;tz=-bumper+.8;horizon=1;}
   else if(car.act==='pit'){
    // pull out to the rear quarter, then swing across the kart's tail
    tz=-KART.l-car.l*.42;horizon=.9;
    tx=car.windup>0?s.u+car.side*(car.w+KART.w+.6):s.u-car.side*1.1;
   }else if(car.act==='shove'){tx=s.u+(spot.side||openSide(s))*(car.w+KART.w-.5);horizon=1;}
   else if(car.act==='brake'){tx=s.u;vt=s.speed-11;}
   if(car.actT<=0)car.act=null;
  }else if(s.boxed){
   if(spot.side&&car.slot!=='quarter')tx=s.u+spot.side*(car.w+KART.w+.12);
   // lean back against the kart's nose and brake steadily rather than letting it ram
   if(car.slot?.startsWith('front'))vt=car.z>bumper+.7?s.speed-3.5:Math.max(0,car.speed-15*dt);
   else if(car.slot==='tail')tz=-bumper-.2;
  }
  // from the kart's road to this unit's own: they differ while it is still short of the turn-off
  car.follow=follows(s,car);
  tx+=routeLine(s.route,s.distance+car.z)-mine;
 }
 const level=(car.tires>0?.5:1)*(.86+.14*car.hp/car.maxHp);
 // Left behind, they floor it; the further back, the harder, but nitro still outruns them.
 car.rush=Math.max(0,(car.rush||0)-dt);
 // In a lull they don't press, and once they lose sight of you they are only guessing.
 const chasing=s.calm&&!car.role?(car.z<-46?-10:-5):car.z<-14?Math.min(2.5,(-14-car.z)*.15):0;
 const lim=(car.top+lvl*.7+chasing)*level;
 if(vt===null)vt=s.speed+clamp((tz-car.z)*1.7,-17,16);
 if(car.role!=='charge'){
  const line=planLine(s,car,tx,horizon);
  tx=line.x;
  // keep elbow room from running mates alongside
  for(const o of s.objects)if(o!==car&&o.type==='pursuer'&&!o.flies&&!o.wrecked&&(o.route||0)===car.route&&Math.abs(o.z-car.z)<o.l+car.l+.5){
   const ou=o.x-routeLine(car.route,s.distance+o.z),dx=me-ou,room=o.w+car.w+.35;
   if(Math.abs(dx)<room+.6)tx=dx>=0?Math.max(tx,ou+room):Math.min(tx,ou-room);
  }
  if(line.into&&car.act!=='ram')vt=Math.min(vt,Math.max(0,(line.into.speed||0)-1));
  vt=Math.min(vt,lim);
 }
 if(car.stun>0)vt=car.speed;
 if(car.role==='charge')car.speed+=(vt-car.speed)*Math.min(1,dt*2);
 else car.speed+=clamp(vt-car.speed,-20*dt,(car.rush>0?17:11.5)*dt);
 const steer=car.stun>0?0:clamp((tx-me)*2.7,-car.turn,car.turn)*clamp(Math.abs(car.speed)/10,0,1);
 car.vx=mix(car.vx,steer,1-Math.exp(-(car.act==='pit'?6.5:4.5)*dt));
 car.yaw=-Math.atan2(car.vx,Math.max(6,Math.abs(car.speed)))*(car.oncoming?-1:1);
}
