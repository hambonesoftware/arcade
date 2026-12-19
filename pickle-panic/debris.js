import * as T from 'three';
import {World,Body,Plane,Sphere,Vec3} from './vendor/cannon-es.js';
import {height} from './hill.js';

// Partition the original indexed surfaces once. Keep named car assemblies
// together and retain the UVs, normals and packed vertex formats on every part.
function fracture(model,kind){
 const parts=new Map(),point=new T.Vector3(),v=new T.Vector3();
 const {width,size}=model;
 model.root.updateMatrixWorld(true);
 model.root.traverse(mesh=>{
  if(!mesh.isMesh)return;
  const source=mesh.geometry, pos=source.attributes.position,index=source.index;
  const bins=new Map();
  let assembly='';
  for(let parent=mesh;parent;parent=parent.parent){
   if(/wheel_|door_|bonnet|boot/i.test(parent.name))assembly=parent.name;
  }
  for(let i=0;i<(index?.count??pos.count);i+=3){
   const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
   point.fromBufferAttribute(pos,a).add(v.fromBufferAttribute(pos,b)).add(v.fromBufferAttribute(pos,c))
    .multiplyScalar(1/3).applyMatrix4(mesh.matrixWorld);
   const x=point.x/width+.5,y=point.y/size.y,z=point.z/width+.5;
   const ring=Math.floor((Math.atan2(z-.5,x-.5)+Math.PI)*.95);
   let tag;
   switch(kind){
    case 'hero':tag=Math.min(4,Math.floor(x*5));break;
    case 'bin':tag=y>.85?'lid':y<.13?'base':'can';break;
    case 'tree':tag=y<.33?'trunk':ring;break;
    case 'fence':tag=Math.floor((x+y*.24)*6);break;
    case 'crate':tag=(Math.abs(x-.5)>Math.abs(z-.5)?(x>.5?'r':'l'):(z>.5?'f':'b'))+Math.floor(y*3);break;
    case 'car':tag=assembly||(mesh.material.transparent?'glass':y>.6?'roof':'body');break;
    default:tag=ring+6*Math.floor(y*(kind==='tower'?3:2));
   }
   if(!bins.has(tag))bins.set(tag,[]);
   bins.get(tag).push(a,b,c);
  }
  for(const [tag,indices] of bins){
   if(!parts.has(tag))parts.set(tag,new T.Group());
   const g=new T.BufferGeometry();
   for(const [key,attr] of Object.entries(source.attributes))g.setAttribute(key,attr);
   g.setIndex(indices);
   const box=new T.Box3();
   for(const i of indices)box.expandByPoint(v.fromBufferAttribute(pos,i));
   g.boundingBox=box;g.boundingSphere=box.getBoundingSphere(new T.Sphere());
   const piece=new T.Mesh(g,mesh.material);
   piece.applyMatrix4(mesh.matrixWorld);piece.castShadow=true;
   parts.get(tag).add(piece);
  }
 });
 return [...parts.values()].map(group=>{
  const box=new T.Box3().setFromObject(group),center=box.getCenter(new T.Vector3());
  for(const child of group.children)child.position.sub(center);
  return {group,center,radius:box.getSize(new T.Vector3()).length()*.18};
 });
}

export function makeDebris(scene,limit){
 const world=new World({gravity:new Vec3(0,-19,0)});
 const ground=new Body({mass:0,shape:new Plane()});
 ground.quaternion.setFromEuler(-Math.PI/2+Math.atan(.17),0,0);
 world.addBody(ground);
 world.defaultContactMaterial.restitution=.36;
 const active=[],pool=[],templates=new Map();
 function recycle(i){
  const [part]=active.splice(i,1);
  scene.remove(part.mesh);world.removeBody(part.body);
  pool.push(part.body);
 }
 function burst(model,kind,x,d,scale,yaw,speed){
  if(!templates.has(kind))templates.set(kind,fracture(model,kind));
  const spin=kind==='rock'?3:kind==='tree'?5:10;
  for(const piece of templates.get(kind).slice(0,limit)){
   if(active.length===limit)recycle(0);
   const body=pool.pop()||new Body({mass:1,shape:new Sphere(1),collisionFilterGroup:2,collisionFilterMask:1});
   const offset=piece.center.clone().multiplyScalar(scale).applyAxisAngle(new T.Vector3(0,1,0),yaw);
   body.shapes[0].radius=Math.max(.04,piece.radius*scale);
   body.shapes[0].updateBoundingSphereRadius();body.updateBoundingRadius();body.updateMassProperties();
   body.position.set(x+offset.x,height(x,d)+offset.y+.18,-d+offset.z);
   body.quaternion.setFromEuler(0,yaw,0);
   body.velocity.set(offset.x*3+Math.random()*6-3,2+Math.random()*5,-speed*(.68+Math.random()*.54));
   // On a fatal hit the camera stops. Rebound toward it so the pieces
   // remain visible in front of the solid object that ended the run.
   if(kind==='hero')body.velocity.set(offset.x*7+(Math.random()-.5)*2,3+Math.random()*2,1.5+Math.random()*1.4);
   body.angularVelocity.set(spin*(Math.random()-.5),spin*(Math.random()-.5),spin*(Math.random()-.5));
   body.aabbNeedsUpdate=true;world.addBody(body);
   const mesh=piece.group.clone();mesh.scale.setScalar(scale);scene.add(mesh);
   active.push({body,mesh,life:1.55});
  }
 }
 return {burst,clear(){while(active.length)recycle(0);},update(dt,d,base){
  if(!active.length)return;
  ground.position.set(0,base,-d);ground.aabbNeedsUpdate=true;
  if(dt)world.step(1/60,dt,3);
  for(let i=active.length-1;i>=0;i--){
   const p=active[i],{body,mesh}=p;
   p.life-=dt;
   if(p.life<=0||body.position.z+d>1.55){recycle(i);continue;}
   mesh.position.copy(body.position);mesh.position.y-=base;mesh.position.z+=d;
   mesh.quaternion.copy(body.quaternion);
   if(p.life<.35)mesh.scale.multiplyScalar(Math.max(0,p.life/(p.life+dt)));
  }
 }};
}

