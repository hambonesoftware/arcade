import * as THREE from 'three';
import {rbox,cyl,geo,bakeStatic} from './models.js';

// Add-ons use the Blender roadster's local axes. The rim rotates with its
// spindle. The caliper only follows steering and suspension.
export function fitHardware(car){
 const items=[],wheels=car.userData.wheels;
 const metal=new THREE.MeshStandardMaterial({color:0xbdc9d2,roughness:.23,metalness:.7});
 const carbon=new THREE.MeshStandardMaterial({color:0x10171d,roughness:.36,metalness:.22});
 const blue=new THREE.MeshStandardMaterial({color:0x107afa,roughness:.22,metalness:.38});
 const finishes={};
 function group(parent,id,axis='y',shift=.55){
  const g=new THREE.Group();
  g.name='Upgrade '+id;
  parent.add(g);
  items.push({id,g,axis,shift});
  finishes[id]??=metal.clone();
  return g;
 }
 function add(g,shape,m,x,y,z,rx=0,ry=0,rz=0){
  const part=new THREE.Mesh(shape,m);
  part.position.set(x,y,z);part.rotation.set(rx,ry,rz);g.add(part);
 }
 const ring=(r,t)=>geo('tune-'+r+'-'+t,()=>new THREE.TorusGeometry(r,t,6,36));
 for(const w of wheels){
  const side=Math.sign(w.position.x),hw=w.position.z<0?.112:.134,r=w.position.y;
  w.userData.stockX=w.position.x;
  const rim=group(w.userData.spin,'tyres','x',side*.25);
  add(rim,ring(.77*r,.012),finishes.tyres,side*hw*.98,0,0,0,Math.PI/2);
  add(rim,cyl(.047,.047,.036),finishes.tyres,side*hw*.78,0,0,0,0,Math.PI/2);
  const brake=group(w,'brakes','x',side*.28);
  add(brake,rbox(.04,.152,.072,.015,1),finishes.brakes,side*.026,0,.135);
 }
 const engine=group(car,'engine');
 add(engine,rbox(.36,.087,.408,.035,2),carbon,0,.623,-1.126,-.206);
 add(engine,rbox(.307,.046,.021,.009,1),finishes.engine,0,.602,-1.33,-.206);
 add(engine,rbox(.264,.027,.024,.007,1),carbon,0,.602,-1.336,-.206);
 const bottle=group(car,'nitro');
 add(bottle,cyl(.081,.081,.43,24),blue,.26,.67,.02);
 for(const y of [.54,.79])add(bottle,cyl(.085,.085,.026),metal,.26,y,.02);
 add(bottle,cyl(.032,.081,.055),blue,.26,.912,.02);
 add(bottle,cyl(.025,.025,.045),metal,.26,.96,.02);
 add(bottle,cyl(.048,.048,.019),finishes.nitro,.26,.988,.02);
 const shifter=group(car,'gearbox');
 add(shifter,cyl(.013,.019,.21),metal,0,.552,-.05);
 add(shifter,cyl(.036,.025,.052),finishes.gearbox,0,.679,-.05);
 const tips=group(car,'exhaust','z',.55),aero=group(car,'aero'),turbo=group(car,'turbo');
 for(const s of [-1,1]){
  for(const x of [.165,.285]){
   add(tips,cyl(.058,.058,.118,24),finishes.exhaust,s*x,.305,1.781,Math.PI/2);
   add(tips,cyl(.047,.047,.012,24),carbon,s*x,.305,1.839,Math.PI/2);
  }
  add(aero,rbox(.12,.057,1.38,.021,1),carbon,s*.743,.118,0);
  add(aero,rbox(.025,.022,1.34,.009,1),finishes.aero,s*.798,.12,0);
  add(turbo,rbox(.108,.09,.32,.032,1),carbon,s*.478,.674,.882);
  for(let j=0;j<4;j++)add(turbo,rbox(.111,.023,.026,.007,1),finishes.turbo,s*.478,.721,.77+j*.069);
 }
 add(aero,rbox(1.42,.047,.16,.018,1),carbon,0,.11,-1.67);
 // Collapse fixed pieces while preserving the independently tinted accents.
 for(const {g,id} of items)bakeStatic(g,g.children.filter(m=>m.material===finishes[id]));
 const colors=[0xffffff,0xffae32,0x27ebff,0xff4d81];
 return (state,parked)=>{
  const levels=state.parts||{},r=state.rally,active=parked&&r?.result?.installed;
  const u=Math.min(1,r?.fitTime??1);
  const lift=active&&['tyres','brakes','suspension'].includes(active)?Math.sin(Math.PI*u):0;
  for(const w of wheels)w.position.x=w.userData.stockX*(1+lift*.49);
  for(const {id,g,axis,shift} of items){
   const level=levels[id]||0;
   g.visible=level>0;
   if(!g.visible)continue;
   finishes[id].color.setHex(colors[level]);
   g.position[axis]=id===active?shift*(1-THREE.MathUtils.smoothstep(u,0,.78)):0;
  }
  return {lift:lift*.19,lower:(levels.suspension||0)*.012};
 };
}
