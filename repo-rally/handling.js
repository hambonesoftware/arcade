// Road-relative angles are radians. Positive yaw points right. The tyres turn
// the nose first, then pull the velocity vector toward it as traction allows.
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const follow=(x,y,rate,dt)=>x+(y-x)*(1-Math.exp(-rate*dt));
export function steerCar(s,dt,inp,steer,grip,lock){
 const v=s.speed, wet=s.wetness, assist=!!inp.assist;
 const throttle=clamp(inp.throttle??1,0,1);
 s.throttle=follow(s.throttle,inp.brake?0:throttle,8,dt);
 s.brakePressure=follow(s.brakePressure,clamp(+inp.brake||0,0,1),inp.brake?16:22,dt);
 const counter=s.drift*steer<-.12;
 const slide=s.slide;
 const speed=Math.max(15,v);
 const traction=grip*(1-.18*wet)*(1-.11*s.brakePressure);
 const understeer=1/(1+.22*Math.max(0,v/34-1)**2+.08*wet*Math.abs(steer));
 const bend=s.corner*(assist ? .56:1)*(1-.83*slide);
 const turn=(steer-s.drift*.5*slide)*(1-.45*slide);
 const lateral=turn*lock*traction*understeer+bend;
 // Slip angle between the chassis and its path. Countersteering catches the rear.
 const rear=s.drift*slide*(.4+.11*wet)*(counter ? .46:1);
 const lastSlip=s.slip;
 s.slip=follow(s.slip,rear,counter?14:8,dt);
 // The rear rotates around the travel vector without kicking the car sideways.
 s.heading+=s.slip-lastSlip;
 const aim=Math.atan2(lateral,speed)+s.slip;
 // Unwind quickly on release or reversal. Keep momentum during a committed slide.
 const unwind=Math.abs(steer)<.05||steer*s.vx<0;
 const catchUp=(unwind?1:0)*(1-slide);
 const rate=clamp((aim-s.heading)*((assist?21:18)+10*catchUp),-3.3,3.3);
 s.yawRate=follow(s.yawRate,rate,34+12*catchUp-5*wet,dt);
 s.heading=clamp(s.heading+s.yawRate*dt,-.91,.91);
 const old=s.vx;
 const desired=clamp(Math.tan(s.heading-s.slip)*v,-17,17);
 const response=((assist?15:13)+10*catchUp)*(1-.27*wet)*(1-.57*slide);
 s.vx=follow(old,desired,response,dt);
 s.lateralG=follow(s.lateralG,clamp((s.vx-old)/dt/22-s.corner/12,-1,1),9,dt);
 s.wheel=follow(s.wheel,steer*.38-s.slip*.91,14,dt);
}

export function settleBody(s,dt,acc){
 // Damped spring for nose dive, squat and lateral weight transfer.
 const pitch=clamp(acc*.0027,-.068,.046);
 s.pitchRate+=dt*((pitch-s.pitch)*138-s.pitchRate*17);
 s.pitch+=s.pitchRate*dt;
 s.rollRate+=dt*((s.lateralG*.079*(1-.15*(s.parts?.suspension||0))-s.roll)*112-s.rollRate*15);
 s.roll+=s.rollRate*dt;
}
