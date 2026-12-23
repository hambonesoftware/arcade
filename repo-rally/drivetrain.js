// The gearbox you hear (and the gear on the speedometer). Pure: no DOM, no audio.
const TOP_SPEED=[11,18,25,32.5,40.5,54];      // m/s at the redline in each gear
export const IDLE=1100, REDLINE=7600;
export function newGearbox(){return {gear:1,rpm:IDLE,load:0,shiftT:0,speed:0};}
// Step the box. Returns 1 on an upshift, -1 on a downshift, 0 otherwise.
export function shiftGears(box,speed,dt,flatOut=false){
 const accel=dt>0?(speed-box.speed)/dt:0;box.speed=speed;
 let g=box.gear,change=0;
 if(g<6&&speed>TOP_SPEED[g-1]*(flatOut?.99:.955))g++;
 else if(g>1&&speed<TOP_SPEED[g-2]*.86)g--;
 if(g!==box.gear){change=Math.sign(g-box.gear);box.gear=g;box.shiftT=change>0?.13:.09;}
 box.shiftT=Math.max(0,box.shiftT-dt);
 const rpm=IDLE+(REDLINE-IDLE)*Math.min(1.02,speed/TOP_SPEED[box.gear-1]);
 box.rpm+=(rpm-box.rpm)*(1-Math.exp(-dt*22));
 // how hard the engine is working: drops off the throttle in a shift, idles along at a cruise
 const load=box.shiftT>0&&change>=0?0:Math.max(flatOut?1:.42,Math.min(1,.45+accel*.09))*(accel<-6?.25:1);
 box.load+=(load-box.load)*(1-Math.exp(-dt*(load<box.load?30:9)));
 return change;
}
