// All distances are measured down the centre line. Keep collision simulation in
// road coordinates, including on bends. One lap contains 200 sections of 24 m.
export const LAP = 4800;
export const CHUNK = 24;
// Four 2.8 m lanes and shoulders. HALF is where the pavement ends, LIMIT how far the middle of
// the kart can go before its side meets the barrier.
export const HALF = 6.25, LIMIT = 5.6, SPUR = 3.25;
const phase = d => ((d % LAP) + LAP) % LAP;
const tunnels = [[144,192], [2952,3072]];
// Each crossing occupies the middle eight metres of a road tile.
const spans = [24,192,1728,3096,4032];
export function viaductAt(distance){
  const d=phase(distance);
  return spans.includes(d-d%CHUNK) && Math.abs(d%CHUNK-12)<=4;
}
export function viaductShade(distance){
  if(!viaductAt(distance))return 0;
  return Math.min(1,(4-Math.abs(phase(distance)%CHUNK-CHUNK/2))/2);
}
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
export const TURN = 2*Math.PI/320, GRADE = 2*Math.PI/300;
export const SWEEP = 20.8, RISE = 4.3, BANK = .052;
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
const spurs = [[48,1],[1968,-1],[3888,1]];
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
// Passing lanes taper over one chunk at each end. A side of 0 opens both shoulders.
const passing = [[24,144,-1],[1776,1872,-1],[2688,2760,0],[3984,4032,0]];
export function passingWidth(distance,side){
  const d=phase(distance);
  for(const [start,end,edge] of passing){
    if(d>start && d<end && (!edge || edge===side))
      return SPUR*Math.min(1,(d-start)/CHUNK,(end-d)/CHUNK);
  }
  return 0;
}
// The dock loading deck shelters the left lane, leaving the through lanes exposed.
export function underDeck(distance,x){
  const d=phase(distance);
  return d>=48 && d<120 && x < -HALF;
}
export function laneLimit(distance,side){
  const spur=bypassAt(distance);
  return LIMIT+passingWidth(distance,side)+(spur && spur.side===side ? spur.width : 0);
}

// Side streets: a turn-off peels away from the outer lane, runs behind the buildings and joins
// the main road again. A street is its own centre line in the same road coordinates, so whatever
// is on it (you, a pursuer, a hideout) just carries the street's id as its `route`; 0 is the
// main road. Starts are picked so the main road's own bends ease the turn in and out.
export const STREET_HALF = 3.4, STREET_LIMIT = 2.75;   // pavement edge, and how far the kart can go
const TAPER = 84, OFFSET = 24, INNER = LIMIT - STREET_LIMIT;
export const STREETS = [
  {id:1, name:'Cannery Alley', hideout:'Cannery Loft', zone:'plaza',   start:624,  side:-1, length:216},
  {id:2, name:'The Boardwalk', hideout:'Tidepool Pier', zone:'beach',   start:1440,  side:1,  length:216},
  {id:3, name:'Barn Track',    hideout:'Cider Barn', zone:'orchard', start:2400, side:1,  length:216},
  {id:4, name:'Quarry Cut',    hideout:'Slate Hollow', zone:'cliff',   start:3216, side:-1, length:216},
  {id:5, name:'Hangar Row',    hideout:'Hangar Five', zone:'airport', start:4176, side:-1, length:216},
];
const smooth = u => u*u*(3-2*u);
// Until here the turn-off and the outer lane are one piece of road; past it they are separate.
export const GORE = (() => { let t=0; while(INNER+(OFFSET-INNER)*smooth(t/TAPER)-STREET_HALF < HALF+.5) t+=.25; return t; })();
// The street alongside this stretch of main road, and how far along it we are.
export function streetAt(distance, margin=0) {
  const d=phase(distance);
  for(const street of STREETS){
    let t=d-street.start;
    if(t<-LAP/2)t+=LAP;
    if(t>=-margin && t<street.length+margin)return {street, t, split:t>=GORE && t<=street.length-GORE};
  }
  return null;
}
function along(route, distance) {
  const street=STREETS[route-1];
  let t=phase(distance)-street.start;
  if(t>LAP/2)t-=LAP; else if(t<-LAP/2)t+=LAP;
  const out=t>street.length/2, u=Math.max(0,Math.min(1,(out?street.length-t:t)/TAPER));
  return {street, t, u, dir:out?-1:1};
}
// The centre line of a route in road coordinates, its slope (metres sideways per metre along)
// and the curvature it adds to the main road's.
export function routeLine(route, distance) {
  if(!route)return 0;
  const {street,u}=along(route,distance);
  return street.side*(INNER+(OFFSET-INNER)*smooth(u));
}
export function routeSlope(route, distance) {
  if(!route)return 0;
  const {street,u,dir}=along(route,distance);
  return street.side*dir*(OFFSET-INNER)*6*u*(1-u)/TAPER;
}
export function routeCurve(route, distance) {
  if(!route)return 0;
  const {street,t,u}=along(route,distance);
  return t<0||t>street.length||u>=1 ? 0 : street.side*(OFFSET-INNER)*6*(1-2*u)/TAPER/TAPER;
}
// A slip lane opens beside the outer lane 40 m before a street leaves, and again where it joins.
export const SLIP = 40, SLIP_WIDTH = 2.3;
export function slipAt(distance) {
  const near=streetAt(distance,SLIP);
  if(!near || near.split)return null;
  const {street,t}=near, before=t<street.length/2 ? t : street.length-t;   // metres past the start, or short of the end
  return {street, width:SLIP_WIDTH*Math.min(1,(before+SLIP)/28)};
}
// How far the middle of the kart can go to each side, given the road it is on.
export function roadBounds(route, distance) {
  const here=streetAt(distance);
  if(route && here?.split){
    const c=routeLine(route,distance);
    return [c-STREET_LIMIT,c+STREET_LIMIT];
  }
  const lo=-laneLimit(distance,-1), hi=laneLimit(distance,1), slip=slipAt(distance);
  if(!slip)return [lo,hi];
  const reach=Math.max(LIMIT+slip.width, here ? Math.abs(routeLine(slip.street.id,distance))+STREET_LIMIT : 0);
  return slip.street.side<0 ? [Math.min(lo,-reach),hi] : [lo,Math.max(hi,reach)];
}
// Which route something at x belongs to while the two are still joined.
export function chooseRoute(route, distance, x) {
  const here=streetAt(distance);
  if(!here)return 0;
  if(here.split)return route;
  const out=x*here.street.side;
  return out>LIMIT+.4 ? here.street.id : out<LIMIT-.3 ? 0 : route;
}
// Two places are apart when buildings stand between them: one on the street, one on the main road.
export function apart(routeA, distanceA, routeB, distanceB) {
  const a=streetAt(distanceA), b=streetAt(distanceB);
  if(!a?.split || !b?.split)return false;
  return routeA!==routeB;
}

// The drawbridge between the Docklands and the beach: two leaves, `leaf` metres each, that meet
// in the middle at `at`.
export const BRIDGE = {at:1056, leaf:12};
// Metres to the middle of it; negative for the first stretch after it.
export function toBridge(distance) {
  const d=BRIDGE.at-phase(distance);
  return d<-60 ? d+LAP : d;
}
// Ordinary road all the way across, with nothing opening off it, so a gate can shut it. Beside a
// side street counts: that is another way round.
export function plainRoad(distance, margin=10) {
  return [-margin,0,margin].every(k=>{
    const d=distance+k, st=streetAt(d,SLIP);
    return !bypassAt(d) && !tunnelAt(d) && !passingWidth(d,-1) && !passingWidth(d,1) &&
      !(st && !st.split) && Math.abs(toBridge(d))>BRIDGE.leaf+14;
  });
}
export function nextPlain(distance, margin) {
  for(let n=0;n<150 && !plainRoad(distance,margin);n++)distance+=4;
  return distance;
}
