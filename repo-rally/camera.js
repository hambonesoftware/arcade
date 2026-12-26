import {BANK,centre,routeLine,routeSlope,roadBounds} from './route.js';

export const views=['Close Chase','Far Chase','Hood'];
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const follow=(value,target,rate,dt)=>value+(target-value)*(1-Math.exp(-rate*dt));
const rad=Math.PI/180;

// Three uses a vertical lens angle. Cap the horizontal angle on wide screens,
// and retain enough vertical clearance for the spoiler and road on tall ones.
export function verticalFov(horizontal,aspect){
 const landscape=2*Math.atan(Math.tan(horizontal*rad/2)/Math.max(1,aspect))/rad;
 return Math.min(landscape,64+(horizontal-78)*.55)+clamp(1-aspect,0,.6)*10;
}

export function drivingCamera(){
 let last,angle=78,pull=0,bob=0,lag=0,swing=0,pan=0,heading=0;
 return function pose(s,profile,view,aspect,dt,reduce){
  const hood=view==='Hood',far=view==='Far Chase';
  const speed=clamp((s.speed-14)/20,0,1);
  const target=reduce?87:78+9*speed+11*s.boost;
  const slope=routeSlope(s.route,s.distance);
  const roadYaw=-Math.atan(slope);
  if(last!==s){
   last=s;angle=target;
   pull=bob=lag=swing=pan=0;
   heading=roadYaw;
  }
  const bank=profile[0]*BANK;
  const ground=bank*clamp(s.x,-8,8);
  const ahead=reduce?20:16+speed*8+s.boost*3;
  const road=centre(profile,ahead);
  const bend=road.x+routeLine(s.route,s.distance+ahead)-routeLine(s.route,s.distance)-ahead*slope;
  angle=follow(angle,target,6,dt);
  const turn=clamp(bend/ahead,-.17,.17);
  pan=reduce?turn:follow(pan,turn,8,dt);
  // Pitch already measures power squat and braking dive. Filter the much
  // smaller crest response separately to avoid sending wheel chatter to the eye.
  pull=follow(pull,clamp(s.pitch*5,-.19,.24),6,dt);
  bob=follow(bob,clamp(road.y*.13+s.pitch*.54,-.09,.09),9,dt);
  lag=follow(lag,clamp(-s.vx*.065,-.6,.6),10,dt);
  swing=follow(swing,clamp(-s.slip*2.7,-1.15,1.15),7,dt);
  const fov=verticalFov(angle,aspect);
  heading=follow(heading,roadYaw,12,dt);
  const motion=reduce?0:1;
  const lead=pan*(reduce ? .25 : .75);
  if(hood){
   const nose=roadYaw-s.heading+s.fish*1.05;
   // Mount just ahead of the windscreen. Follow chassis rotation while
   // keeping the vanishing point closer to the travel direction in a slide.
   const mount=.74, eye=.83+clamp((fov-47)*.004,0,.15);
   const x=s.x-mount*Math.sin(nose),z=-mount*Math.cos(nose);
   return {fov,x,y:bank*clamp(x,-8,8)+eye+mount*s.pitch,
    z,yaw:nose+motion*(s.slip*.36-lead*.48),
    pitch:-.115+motion*(s.pitch*.72+road.y/ahead*.45),
    roll:motion*(bank*.75+s.roll*.32)};
  }
  const narrow=clamp((1.2-aspect)/.74,0,1);
  const wide=clamp((aspect-16/9)*1.15,0,1);
  const back=(far?6.35:4.5)+narrow*2.2+wide*.55+
    motion*(pull+.22*s.boost+Math.abs(swing)*.42);
  const height=(far?2.22:1.45)+narrow*.4+motion*bob;
  const yaw=heading-motion*.19*(s.heading-s.slip);
  const side=motion*(lag+swing)*(1-.55*narrow);
  // Limit lateral camera travel near walls without moving the car itself.
  const [left,right]=roadBounds(s.route,s.distance);
  const lateral=clamp(side,Math.min(0,left-s.x),Math.max(0,right-s.x));
  const x=s.x+back*Math.sin(yaw)+lateral*Math.cos(yaw);
  const z=back*Math.cos(yaw)-lateral*Math.sin(yaw);
  // Compose against the rear tyre contact patch as the lens changes.
  const down=Math.atan2(height,back-2.05)-Math.atan(.81*Math.tan(fov*rad/2));
  return {fov,x,y:ground+height,z,
   yaw:yaw+Math.atan2(lateral,back+1.8)-lead*(1-.5*narrow),
   pitch:-clamp(down,.047,.235)+motion*road.y/ahead*.48,
   roll:reduce?0:bank*.44-s.vx*.0018+s.roll*.13};
 };
}
