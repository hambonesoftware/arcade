// All distances are measured down the centre line. Keep collision simulation in
// road coordinates, including on bends. One lap contains 560 sections of 24 m.
export const LAP = 13440;
export const CHUNK = 24;
// Four 2.8 m lanes and shoulders. HALF is where the pavement ends, LIMIT how far the middle of
// the kart can go before its side meets the barrier.
export const HALF = 6.25, LIMIT = 5.6, SPUR = 3.25;
const phase = d => ((d % LAP) + LAP) % LAP;
export const RUNWAY=11724; // centre of the crossing
const tunnels = [[144,192],[1992,2088],[5736,5784],[7248,7320],[8424,8544],[9912,10056]];
// Each crossing occupies the middle eight metres of a road tile.
const spans = [24,192,1608,3600,4752,6840,8568,10272,11232,12576];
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

// Hand-placed stations [metres, signed bend in 1/km, grade in percent].
// A positive bend turns right. Leave the drawbridge and runway decks flat.
const stations=[
 // Docklands: freight yards, two square approaches and the cannery dogleg.
 [0,0,0],[96,0,0],[148,-5,1],[207,-6,-2],[266,0,0],[312,0,0],
 [359,7.7,2],[396,7.7,2],[448,0,-2],[496,-7,-1],[550,-5,0],
 [624,7.7,1],[670,5,0],[708,0,0],[785,-7,0],[847,-2,-2],[922,0,0],
 // Container yard, dock tunnel and the approach to the river.
 [1000,5,1],[1090,5,1],[1190,-6,-1],[1260,-6,-1],[1340,0,0],
 [1490,0,0],[1570,6.3,3],[1640,2,1],[1710,-6.5,-3],[1780,-3,-2],
 [1900,0,0],[1980,0,-3],[2060,2,0],[2150,5,3],[2210,0,2],
 [2290,-6,0],[2380,-4,0],[2460,1,-1],[2570,4,0],[2688,0,0],
 // Coast: bridge approach, long open sweeps and a straight by the pier.
 [2832,0,0],[2988,0,0],[3062,3.6,2],[3152,3.6,-2],[3232,0,0],
 [3312,-6.9,0],[3382,0,0],[3462,6.4,0],[3532,2,0],[3600,0,1],
 [3652,-3.2,1],[3712,-3.2,-2],
 [3840,0,0],[4000,0,0],[4140,3.1,1],[4280,2,1],[4400,-2.7,-1],
 [4550,-3.5,-1],[4660,0,0],[4910,0,0],[5050,4,2],[5160,1,0],[5290,-4,-2],
 // Orchard: rolling S curves and a downhill approach to the farm.
 [5520,0,0],[5580,3,4],[5640,6,6],[5700,0,-3],[5760,-6,-6],[5810,-3,-2],
 [5870,5,4],[5920,3,4],[6000,-7.3,-3],[6070,0,0],[6150,6.8,0],
 [6220,2,2],[6280,-5,5],[6360,4,-4],[6410,0,-3],
 [6470,-3,5],[6560,5,1],[6640,4,-5],[6740,-5,-2],[6830,-2,3],
 [6950,4,6],[7030,5,0],[7110,-3,-4],[7210,0,-2],[7340,0,1],
 [7450,-5,5],[7550,-3,0],[7650,5,-5],[7740,3,-1],[7830,-5,3],
 [7920,0,4],[8000,4,0],[8064,0,1],[8190,5,5],[8260,1,2],
 // Cliffside: climb through the tunnel, then linked switchbacks.
 [8352,-4,0],[8432,1,6],[8532,3,7],[8582,-6,3],[8627,-6,-4],[8688,7,0],
 [8742,0,0],[8822,-7.4,0],[8882,-2,5],[8932,-7,7],[8982,-6,2],
 [9052,8,-6],[9092,8,-8],[9162,-7.6,-5],[9222,-6.5,-3],
 [9310,0,1],[9420,6.5,6],[9490,4,7],[9570,-7,3],[9650,-5,-4],
 [9740,6,-7],[9820,3,-3],[9910,0,1],[10040,-3,5],[10130,-6,6],
 [10210,5,2],[10290,6,-4],[10370,-6,-7],[10460,-5,-4],[10550,0,0],
 [10640,4,2],[10752,0,0],
 // Airport: taxiway kink, hangar loop and a long runway sprint.
 [11040,0,0],[11140,0,0],[11190,-4,0],[11240,0,0],[11310,0,0],[11376,6.7,0],
 [11430,0,0],[11500,-6.8,0],[11580,0,0],[11860,0,0],[11900,4,1],
 [11950,-4,-1],[12000,0,0],
 [12220,0,0],[12310,5,0],[12410,3,0],[12500,-5,0],[12610,0,0],
 [12900,0,0],[13010,-4,1],[13120,0,0],[13210,4,-1],[13320,0,0],[LAP,0,0]
];
export const BANK=.052;
const bends=new Float64Array(LAP+1),grades=new Float64Array(LAP+1);
for(let j=1;j<stations.length;j++){
 const [a,k,g]=stations[j-1],[b,l,h]=stations[j];
 if(b<=a)throw new Error('Road stations out of order at '+b);
 for(let d=a;d<b;d++){
  const u=(d-a)/(b-a),w=u*u*(3-2*u);
  bends[d]=(k+(l-k)*w)/1000;
  grades[d]=(g+(h-g)*w)/100;
 }
}
function sample(table,d){
 const i=Math.floor(d);
 return table[i]+(table[i+1]-table[i])*(d-i);
}
export const curvature=distance=>sample(bends,phase(distance));

// Integrate once, padding both ends so the mirror and headlights cross
// the lap seam continuously. Subtract the car's tangent in centre().
const pad=200,count=LAP+2*pad+1;
const x=new Float64Array(count),y=new Float64Array(count),slope=new Float64Array(count);
for(let i=1;i<count;i++){
 const d=i-pad;
 slope[i]=slope[i-1]+curvature(d-.5);
 x[i]=x[i-1]+(slope[i-1]+slope[i])*.5;
 y[i]=y[i-1]+sample(grades,phase(d-.5));
}
function position(table,derivative,i){
 const n=Math.floor(i),u=i-n;
 return table[n]+u*(derivative[n]+u*.5*(derivative[n+1]-derivative[n]));
}
const vertical=Float64Array.from(slope,(_,i)=>grades[phase(i-pad)]);
export function roadProfile(distance){
 const i=phase(distance)+pad;
 return {i,x:position(x,slope,i),y:position(y,vertical,i),
  dx:sample(slope,i),dy:sample(vertical,i),bank:-curvature(distance)*BANK/.008};
}
export function centre(p,ahead){
 const d=Math.max(-pad,Math.min(pad-1,ahead)),i=p.i+d;
 return {x:position(x,slope,i)-p.x-d*p.dx,y:position(y,vertical,i)-p.y-d*p.dy,
  bank:-curvature(i-pad)*BANK/.008};
}

// Optional paved spurs. Each has a one-section entry, straight and merge.
const spurs = [[48,1],[3912,1],[5568,-1],[10536,-1],[11088,1]];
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
const passing = [[24,144,-1],[1344,1488,0],[3648,3744,-1],[4704,4896,0],
 [6288,6360,0],[7200,7248,-1],[9312,9408,0],[11184,11232,0],[12672,12864,0]];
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
  {id:2, name:'The Boardwalk', hideout:'Tidepool Pier', zone:'beach',   start:3312,  side:1,  length:216},
  {id:3, name:'Barn Track',    hideout:'Cider Barn', zone:'orchard', start:6000, side:1,  length:216},
  {id:4, name:'Quarry Cut',    hideout:'Slate Hollow', zone:'cliff',   start:8688, side:-1, length:216},
  {id:5, name:'Hangar Row',    hideout:'Hangar Five', zone:'airport', start:11376, side:-1, length:216},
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
export const BRIDGE = {at:2928, leaf:12};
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
