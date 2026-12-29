import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {bakeStatic} from './models.js';

// Every upgrade as a real part on the car, one look per stage (tools/build_parts.py, in the car's
// own axes). Body parts bolt straight on. Wheel parts are modelled once, for a right-hand wheel.
const BODY={engine:'Engine',nitro:'Nitro',exhaust:'Exhaust',gearbox:'Gearbox',aero:'Aero',turbo:'Turbo'};
const SIGNATURE={ram:'Sig_1',riptide:'Sig_2',runflat:'Sig_3',blackout:'Sig_4',scrambler:'Sig_5'};
const ENTER={engine:['y',.55],nitro:['y',.5],gearbox:['y',.4],turbo:['y',.45],exhaust:['z',.6],aero:['y',.4],
 ram:['z',-.6],riptide:['y',-.2],runflat:['z',.4],blackout:['y',.35],scrambler:['y',.5]};
const RIM={r:.300,hw:.134};          // what the rims were modelled at

export function fitParts(car,onChange=()=>{}){
 const wheels=car.userData.wheels;
 let kit=null,wanted=false,built='',moving=null,groups={};
 const load=()=>{
  if(wanted)return;
  wanted=true;
  new GLTFLoader().loadAsync(new URL('../assets/cars/parts.glb',import.meta.url).href).then(({scene})=>{
   scene.updateMatrixWorld(true);
   scene.traverse(o=>{if(o.isMesh){o.castShadow=!o.material.name.includes('Glow');o.receiveShadow=true;}});
   kit=scene;built='';
  }).catch(e=>{wanted=false;console.warn('Upgrade models unavailable',e);});
 };
 for(const w of wheels){
  const side=Math.sign(w.position.x)||1;
  Object.assign(w.userData,{stockX:w.position.x,side,stock:[...w.userData.spin.children],r:w.position.y,hw:w.position.z<0?.112:.134});
 }
 // A left-hand copy: turned inside out, so put the triangles back the right way round.
 const flipped=new Map();
 function mirrored(g){
  if(!flipped.has(g)){
   const m=(g.index?g.toNonIndexed():g.clone()).scale(-1,1,1);
   for(const a of Object.values(m.attributes)){
    for(let i=0;i<a.count;i+=3)for(let k=0;k<a.itemSize;k++){
     const b=a.array[(i+1)*a.itemSize+k];
     a.array[(i+1)*a.itemSize+k]=a.array[(i+2)*a.itemSize+k];a.array[(i+2)*a.itemSize+k]=b;
    }
   }
   flipped.set(g,m);
  }
  return flipped.get(g);
 }
 function copy(name,left=false){
  const o=kit.getObjectByName(name)?.clone(true)||new THREE.Group();
  if(left)o.traverse(m=>{if(m.isMesh)m.geometry=mirrored(m.geometry);});
  return o;
 }
 const drop=o=>{o.removeFromParent();o.traverse(m=>{if(m.isMesh)m.geometry.dispose();});};
 let made=[];
 function group(parent,name,...children){
  const g=new THREE.Group();
  g.name=name;
  for(const c of children)g.add(c);
  bakeStatic(g);
  parent.add(g);made.push(g);
  return g;
 }
 // `loose` is the part being fitted: it stays apart from the rest, so it can fly in.
 function build(levels,loose){
  for(const g of made)drop(g);
  made=[];groups={};
  const fixed=[];
  for(const [id,name] of [...Object.entries(BODY),...Object.entries(SIGNATURE)]){
   const level=levels[id]||0;
   if(!level)continue;
   const node=copy(SIGNATURE[id]?name:name+'_'+level);
   if(id===loose)groups[id]=group(car,'Upgrade '+id,node);
   else fixed.push(node);
  }
  if(fixed.length)group(car,'Upgrades',...fixed);
  const rim=levels.tyres||0,disc=levels.brakes||0,coil=levels.suspension||0;
  for(const w of wheels){
   const {side,stock,r,hw,spin}=w.userData,left=side<0,size=[hw/RIM.hw,r/RIM.r,r/RIM.r];
   for(const o of stock)o.visible=!rim;
   const turning=[];
   if(rim){const o=copy('Rim_'+rim,left);o.scale.set(...size);turning.push(o);}
   if(levels.runflat){const o=copy('Ring',left);o.scale.set(hw,r,r);turning.push(o);}
   // open rims show the disc; the stock wheel is solid, so an upgraded one sits just proud of it
   if(rim||disc){
    const o=copy('Disc_'+disc,left);
    o.scale.set(...size);o.position.x=rim?0:side*.015;
    turning.push(o);
   }
   if(turning.length)group(spin,rim?'Upgrade tyres':'Upgrade hub',...turning);
   if(disc){const o=copy('Caliper_'+disc,left);o.scale.set(...size);o.position.x=rim?0:side*.015;group(w,'Upgrade brakes',o);}
   if(coil){
    const g=group(w,'Upgrade suspension',copy('Coil_'+coil,left));
    (groups.coils??=[]).push(g);
   }
  }
  onChange();
 }
 const levelsOf=(state,parked)=>{
  const fitted=state.parts||{},try_=parked&&!state.rally.result.installed&&state.rally.preview;
  return try_?{...fitted,[try_]:(fitted[try_]||0)+1}:fitted;
 };
 // Returns how far the car is jacked up, and how low it sits.
 return (state,parked)=>{
  const levels=levelsOf(state,parked),r=state.rally;
  if(parked||Object.keys(levels).length)load();
  const done=parked&&r.result.installed,active=done||(parked?r.preview:null),u=parked?Math.min(1,r.fitTime??1):1;
  if(kit){
   const loose=u<1&&!done?active:null,key=JSON.stringify(levels)+'|'+loose;
   if(key!==built){built=key;moving=loose;build(levels,loose);}
  }
  const wheel=['tyres','brakes','suspension','runflat'].includes(active);
  // Springs and brakes sit behind the wheels, so those stay pulled out until you say yes.
  const smooth=THREE.MathUtils.smoothstep,hold=active==='suspension'?1:active==='brakes'?.75:0;
  const off=!wheel?0:done?hold*(1-smooth(u,0,.6)):hold?hold*smooth(u,0,.5):Math.sin(Math.PI*u);
  const home=1-THREE.MathUtils.smoothstep(u,0,.78);
  for(const w of wheels)w.position.x=w.userData.stockX*(1+off*.49);
  if(moving&&groups[moving]){const [axis,far]=ENTER[moving];groups[moving].position[axis]=far*home;}
  for(const g of groups.coils||[])g.visible=!!parked;
  return {lift:off*.19,lower:(levels.suspension||0)*.012};
 };
}
