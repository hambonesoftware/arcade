import * as THREE from 'three';
import {M,glow,mk,geo,cyl,bakeStatic} from './models.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {streetAt,routeLine} from '../route.js';
import {makeShowroom} from './showroom.js';

// One reusable interior follows the active street. Both ends have their own
// shutter so the service bay can close without blocking a through driver.
export function makeWorkshop(scene,beacon,renderer,pmrem){
 const bay=new THREE.Group();
 bay.name='Workshop';
 scene.add(bay);
 const shell=new THREE.Group();
 bay.add(shell);
 const metal=M('#b6c3cd',{metalness:.42,roughness:.36}),iron=M('#26323b');
 const wall=M('#485863'),black=M('#12171a'),red=M('#ec492e'),gold=M('#ffc147');
 const light=glow('#fff4d8',3.2);
 const cube=geo('shop-unit',()=>new THREE.BoxGeometry());
 const box=(parent,mat,x,y,z,w,h,d,rot=0)=>{
  parent.add(mk(cube,mat,x,y,z,{s:[w,h,d],r:[0,0,rot],cast:false}));
 };
 const ring=(parent,mat,x,y,z,r,tube)=>{
  parent.add(mk(geo('rim-'+r+'-'+tube,()=>new THREE.TorusGeometry(r,tube,8,32)),mat,x,y,z,{cast:false}));
 };
 const disc=(parent,mat,x,y,z,r,h)=>{
  parent.add(mk(cyl(r,r,h,24),mat,x,y,z,{r:[Math.PI/2,0,0],cast:false}));
 };
 // Local Z faces out of the wall. Rails, hangers and hubs sit behind the parts.
 function rack(side,z){
  const panel=new THREE.Group();
  panel.position.set(side*3.54,2.65,z);
  panel.rotation.y=-side*Math.PI/2;
  shell.add(panel);
  box(panel,iron,0,0,0,4.66,2.16,.12);
  for(let i=-4;i<=4;i++)box(panel,wall,0,i*.22,.068,4.54,.055,.025);
  for(const y of [-1.06,1.06])box(panel,metal,0,y,.085,4.66,.065,.1);
  box(panel,light,0,1,.14,4.34,.055,.08);
  const wheel=(x,spokes)=>{
   box(panel,metal,x,.42,.12,.09,1.08,.09);
   disc(panel,iron,x,0,.2,.49,.14);
   ring(panel,black,x,0,.24,.546,.132);
   ring(panel,metal,x,0,.335,.431,.036);
   for(let i=0;i<spokes;i++){
    const a=i*2*Math.PI/spokes;
    box(panel,metal,x+.245*Math.cos(a),.245*Math.sin(a),.34,.37,.078,.06,a);
   }
   disc(panel,red,x,0,.389,.115,.055);
   disc(panel,metal,x,0,.42,.054,.022);
  };
  if(z!==0){
   wheel(-1.49,5);wheel(.03,8);
   // A pair of coilovers with exposed piston rods and spring seats.
   for(const x of [1.19,1.87]){
    box(panel,metal,x,.07,.14,.14,1.52,.16);
    for(const y of [-.77,.77])ring(panel,metal,x,y,.21,.09,.039);
    for(const y of [-.36,.54])box(panel,black,x,y,.2,.44,.08,.25);
    for(let i=0;i<7;i++)box(panel,gold,x,-.29+i*.126,.25,.4,.06,.17,.15);
    box(panel,red,x,-.53,.2,.21,.33,.2);
   }
  }else{
   // Drilled brake rotors with calipers and a twin-tip exhaust.
   for(const x of [-1.6,-.32]){
    disc(panel,metal,x,0,.18,.52,.1);
    disc(panel,iron,x,0,.26,.24,.08);
    disc(panel,metal,x,0,.31,.1,.05);
    for(let i=0;i<12;i++){
     const a=i*Math.PI/6;
     disc(panel,black,x+.41*Math.cos(a),.41*Math.sin(a),.24,.033,.025);
    }
    box(panel,red,x+.43,0,.27,.24,.57,.18);
   }
   for(const x of [.94,1.76]){
    box(panel,iron,x,0,.11,.17,1.88,.15);
    panel.add(mk(cyl(.245,.245,1.02,16),metal,x,.07,.24,{cast:false}));
    panel.add(mk(cyl(.105,.105,1.69,12),metal,x,0,.24,{cast:false}));
    for(const y of [-.29,.43])box(panel,black,x,y,.47,.4,.07,.055);
   }
  }
 }
 // A continuous inner lining also closes the wider barn and hangar bays.
 for(const side of [-1,1]){
  // Short sections follow the road bend instead of cutting through the racks.
  for(let i=0;i<8;i++){
   const z=(i-3.5)*2.7;
   if(side===1)box(shell,iron,0,4.56,z,7.65,.2,2.72);
   box(shell,wall,side*3.77,2.18,z,.27,4.68,2.72);
   box(shell,iron,side*3.59,.65,z,.12,1.4,2.72);
   box(shell,gold,side*3.51,1.36,z,.07,.08,2.72);
  }
  for(const z of [-5.45,0,5.45])rack(side,z);
  for(const z of [-10.55,10.55]){
   box(shell,iron,side*3.56,1.99,z,.23,4.24,.44);
   box(shell,beacon,side*3.41,1.8,z,.055,3.56,.1);
  }
 }
 const shutters=[];
 for(const sign of [-1,1]){
  const z=sign*10.55;
  box(shell,iron,0,4.04,z,7.65,1.08,.34);
  const door=new THREE.Group();
  door.name=sign===1?'Entry shutter':'Exit shutter';
  door.position.z=z;
  bay.add(door);
  box(door,wall,0,1.72,0,7.08,3.72,.18);
  for(let i=1;i<16;i++)box(door,iron,0,i*.223,0,7.1,.035,.235);
  for(const x of [-2.8,2.8])box(door,metal,x,1.75,0,.082,3.55,.26);
  box(door,gold,0,.27,0,7.08,.3,.27);
  for(let i=-8;i<=8;i++)box(door,black,i*.398,.27,0,.2,.35,.28,-.53);
  box(door,black,0,.035,0,7.1,.14,.3);
  bakeStatic(door);
  shutters.push(door);
 }
 bakeStatic(shell);
 // Stream one district at a time. The base workshop stays usable offline or on a slow connection.
 const kits=new Map(),loader=new GLTFLoader();
 function load(zone){
  if(kits.has(zone))return;
  kits.set(zone,null);
  loader.loadAsync(new URL('../assets/workshops/'+zone+'.glb',import.meta.url).href).then(({scene:kit})=>{
   kit.name='Bay '+zone;
   kit.visible=false;
   bay.add(kit);
   kits.set(zone,kit);
  }).catch(e=>console.warn('Workshop unavailable',zone,e));
 }
 const lamps=[];
 for(const z of [6,3,0,-3,-6]){
  const strip=new THREE.Group(),lit=new THREE.MeshBasicMaterial({color:0xfff2d0});
  for(const side of [-1,1]){
   box(strip,iron,side*1.56,3.95,z,.43,.14,2.44);
   box(strip,lit,side*1.56,3.86,z,.34,.05,2.33);
  }
  bay.add(strip);lamps.push(lit);
 }
 const canvas=document.createElement('canvas');
 canvas.width=1024;canvas.height=256;
 const label=new THREE.CanvasTexture(canvas);
 label.colorSpace=THREE.SRGBColorSpace;
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(4.68,1.17),new THREE.MeshBasicMaterial({map:label}));
 sign.position.set(0,2.46,.14);
 shutters[1].add(sign);
 const showroom=makeShowroom(bay,renderer,pmrem),strips=lamps.map(m=>bay.children.find(g=>g.children.some(c=>c.material===m)));
 let last='';
 function identify(street){
  if(last===street.zone)return;
  last=street.zone;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#101921';ctx.fillRect(0,0,1024,256);
  ctx.fillStyle=['','#ff933c','#3af9dc','#ffc46b','#86dbff','#ff6c5d'][street.id];
  ctx.fillRect(0,0,14,256);ctx.fillRect(1010,0,14,256);
  ctx.textAlign='center';ctx.font='bold 44px sans-serif';
  ctx.fillText('SERVICE   /   0'+street.id,512,70);
  ctx.fillStyle='#fff7df';ctx.font='900 103px sans-serif';
  ctx.fillText(street.hideout.toUpperCase(),512,196,940);
  label.needsUpdate=true;
 }
 let room=null;
 function update(s,parked,signal){
  room=null;
  const near=streetAt(s.distance,480);
  if(near){load(near.street.zone);if(s.rally?.target.id===near.street.id)showroom.load(near.street.zone);}
  const here=streetAt(s.distance);
  bay.visible=!!here;
  if(!here){showroom.show(null);return 0;}
  const {street,t}=here,d=t-street.length/2;
  identify(street);
  for(const [zone,kit] of kits)if(kit)kit.visible=zone===street.zone;
  const sec=s.rally?.bayTime??3;
  room=showroom.show(parked?street.zone:null,sec);
  shell.visible=!room;shutters[0].visible=!room;
  for(const g of strips)g.visible=!room;
  if(room)for(const kit of kits.values())if(kit)kit.visible=false;
  for(const [i,mat] of lamps.entries())mat.color.setScalar(parked? .04+2.1*THREE.MathUtils.smoothstep(sec,.28+i*.18,.38+i*.18):1.3);
  bay.position.set(routeLine(street.id,s.distance-d),0,d);
  // Retract into the lintel, including clearance for the trailing camera.
  const open=THREE.MathUtils.smoothstep(d,-55,-24);
  for(const [i,door] of shutters.entries()){
   // You come in by the second one, and it rolls down behind you. The way out stays shut
   // while you're stopping here, unless they are on your tail and you have to go straight through.
   const amount=parked?(i===1?1-THREE.MathUtils.smoothstep(sec,.16,1.04):0):i===0&&s.rally?.target.id===street.id&&d<0&&signal!=='blocked'?0:open;
   door.scale.y=1-.999*amount;
   door.position.y=3.58*amount;
  }
  return s.route===street.id?1-THREE.MathUtils.smoothstep(Math.abs(d),8,11):0;
 }
 return {update,bay,get room(){return room;}};
}
