// All distances are measured down the centre line. Keep collision simulation in
// road coordinates, including on bends. One lap contains 50 sections of 24 m.
export const LAP = 1200;
export const CHUNK = 24;
// Four 2.8 m lanes and shoulders. HALF is where the pavement ends, LIMIT how far the middle of
// the kart can go before its side meets the barrier.
export const HALF = 6.25, LIMIT = 5.6, SPUR = 3.25;
const phase = d => ((d % LAP) + LAP) % LAP;
const tunnels = [[144,192], [792,888]];
export function tunnelAt(distance) {
  const d=phase(distance);
  return tunnels.find(([start,end])=>d>=start && d<end);
}
export function tunnelDepth(distance) {
  const span=tunnelAt(distance), d=phase(distance);
  return span ? Math.min(1,(d-span[0])/7,(span[1]-d)/7) : 0;
}

// Relative to the tangent under the car, so position and steering remain
// continuous across section boundaries. The shader uses the same coefficients.
export const TURN = 2*Math.PI/240, GRADE = 2*Math.PI/300;
export const SWEEP = 12, RISE = 2.6, BANK = .052;
export function roadProfile(distance) {
  const turn=TURN*phase(distance)-1.33, grade=GRADE*phase(distance)+.48;
  return [Math.sin(turn), Math.cos(turn), Math.sin(grade), Math.cos(grade)];
}
// Signed curvature of the centre line under the car (1/m): the second derivative of
// centre().x at ahead=0. Positive bends toward +x, so a car going straight is
// carried toward -x relative to the road.
export function curvature(distance) {
  return -SWEEP*TURN*TURN*Math.sin(TURN*phase(distance)-1.33);
}
export function centre(profile, ahead) {
  const [a,b,c,d]=profile;
  const u=TURN*ahead, v=GRADE*ahead;
  return {
    x:SWEEP*(a*(Math.cos(u)-1)+b*(Math.sin(u)-u)),
    y:RISE*(c*(Math.cos(v)-1)+d*(Math.sin(v)-v)),
    bank:BANK*(a*Math.cos(u)+b*Math.sin(u))
  };
}

// Optional paved spurs. Each has a one-section entry, straight and merge.
const spurs = [[48,1],[552,-1],[1032,1]];
export function bypassAt(distance) {
  const d=phase(distance);
  for(const [start,side] of spurs){
    const local=d-start;
    if(local>=0 && local<3*CHUNK){
      return {side,local,width:SPUR*Math.min(1,local/CHUNK,(3*CHUNK-local)/CHUNK)};
    }
  }
  return null;
}
export function laneLimit(distance,side){
  const spur=bypassAt(distance);
  return LIMIT+(spur && spur.side===side ? spur.width : 0);
}
