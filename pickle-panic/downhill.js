import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {height,surface,makeHill,useRoad} from './hill.js';
import {makeProps} from './props.js';
import {road} from './core.js';
import {makeDebris} from './debris.js';

const keyFor=o=>o.model||o.kind;
const yaw=o=>(o.turn?Math.PI/2:0)+(o.seed-.5)*.46;
const scaleFor=(o,m)=>2*o.r/m.width;
const path='./assets/hill/';
const damp=T.MathUtils.damp;
export async function downhill(canvas,quality,progress){
 const low=quality!=='high';
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const gpu=new T.WebGLRenderer({canvas,antialias:!low,alpha:false,powerPreference:'high-performance'});
 gpu.toneMapping=T.ACESFilmicToneMapping;gpu.toneMappingExposure=1.02;
 gpu.shadowMap.enabled=true;gpu.shadowMap.type=low?T.PCFShadowMap:T.PCFSoftShadowMap;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(52,1,.07,520);
 const sun=new T.DirectionalLight(0xffefcf,2.65);
 sun.castShadow=true;sun.shadow.mapSize.setScalar(low?768:1536);
 sun.shadow.normalBias=.018;sun.shadow.bias=-.00008;
 Object.assign(sun.shadow.camera,{left:-16,right:16,top:16,bottom:-16,near:1,far:75});
 sun.shadow.camera.updateProjectionMatrix();
 scene.add(sun,sun.target);
 scene.fog=new T.FogExp2(0xdde6df,low?.023:.019);
 const ktx=new KTX2Loader().setTranscoderPath('./vendor/examples/jsm/libs/basis/').setWorkerLimit(2).detectSupport(gpu);
 const loader=new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
 const models={};
 const names='pot crate bin rock rockFar fence tree treeFar car carFar shed barn barnFar tower towerFar hero100 hero75 hero50 hero25 hero0 plant grass houseFar tractor mail'.split(' ');
 let loaded=0;
 async function load(key){
  const {scene:asset}=await loader.loadAsync(path+key+'.glb');
  prepare(key,asset);progress(++loaded,names.length);
 }
 function prepare(key,asset){
  const root=new T.Group();root.add(asset);
  const box=new T.Box3().setFromObject(root,true),size=box.getSize(new T.Vector3());
  asset.position.sub(box.getCenter(new T.Vector3()));
  if(!key.startsWith('hero'))asset.position.y+=size.y/2;
  root.updateMatrixWorld(true);
  root.traverse(m=>{
   if(!m.isMesh)return;
   m.castShadow=m.receiveShadow=true;
   if(m.material.transmission){
    m.material.transmission=0;m.material.transparent=true;m.material.opacity=.52;
   }
   if(key.startsWith('hero')&&m.material.map){
    m.material=T.MeshStandardMaterial.prototype.copy.call(new T.MeshPhysicalMaterial(),m.material);
    m.material.clearcoat=.46;m.material.clearcoatRoughness=.19;
   }
  });
  models[key]={root,width:Math.max(size.x,size.z),size};
 }
 const [sky,ground]=await Promise.all([new HDRLoader().loadAsync(path+'sky.hdr'),surface(),...names.map(load)]);
 for(const [key,prop] of Object.entries(makeProps()))prepare(key,prop);
 ktx.dispose();
 sky.mapping=T.EquirectangularReflectionMapping;
 scene.background=scene.environment=sky;scene.environmentIntensity=.39;scene.backgroundIntensity=.78;scene.backgroundRotation.x=-.37;
 const hill=makeHill(scene,models,ground,low);
 const debris=makeDebris(scene,low?14:28);
 const live=new Map(),free=new Map();
 const hero=new T.Group();scene.add(hero);
 let heroKey='',camX=0,camSize=.68,shown=.68,run=null,far=1,behind=6,kick=0,ratio=1,w,h,frames=0,elapsed=0,tick=0;
 const cap=Math.min(devicePixelRatio,low?1.1:1.75);
 ratio=low?Math.min(cap,Math.sqrt(450000/(innerWidth*innerHeight))):cap;
 function resize(width,height){
  w=width;h=height;
  gpu.setPixelRatio(ratio);gpu.setSize(w,h,false);
  camera.aspect=w/h;camera.updateProjectionMatrix();
 }
 function release(o){
  const mesh=live.get(o);
  scene.remove(mesh);live.delete(o);
  free.get(mesh.name).push(mesh);
 }
 function obstacles(s,base){
  for(const o of live.keys())if(o.destroyed||o.z<-behind*.5-o.r||!s.objects.includes(o))release(o);
  for(const o of s.objects){
   if(o.destroyed||o.z<-behind*.5-o.r)continue;
   let key=keyFor(o);
   if(o.z+behind-5>(low?13:24)&&models[key+'Far'])key+='Far';
   if(live.has(o)&&live.get(o).name!==key)release(o);
   if(!live.has(o)){
    const m=models[key];
    if(!free.has(key))free.set(key,[]);
    const mesh=free.get(key).pop()||m.root.clone();
    mesh.name=key;mesh.scale.setScalar(scaleFor(o,m));mesh.rotation.y=yaw(o);
    mesh.traverse(child=>{if(child.isMesh)child.castShadow=!key.endsWith('Far');});
    scene.add(mesh);live.set(o,mesh);
   }
   live.get(o).position.set(o.x,height(o.x,s.distance+o.z)-base-.015,-o.z);
  }
 }
 function render(s,dt,mode){
  if(mode==='paused')dt=0;
  // A new run lays a new hill.
  if(run!==s){run=s;useRoad(d=>road(s,d));hill.reset();camSize=shown=s.size;}
  camSize=damp(camSize,s.size,1.6,dt);shown=damp(shown,s.size,7,dt);
  // How far the camera has pulled back. Haze, shadows and planting reach out with it.
  far=1+(camSize-.68)*.36;
  scene.fog.density=(low?.023:.019)/far;
  if(Math.abs(sun.shadow.camera.right-16*far)>far){const b=16*far;Object.assign(sun.shadow.camera,{left:-b,right:b,top:b,bottom:-b,far:75*far});sun.shadow.normalBias=.018*far;sun.shadow.camera.updateProjectionMatrix();}
  const base=height(0,s.distance),y=height(s.x,s.distance)-base;
  hill(s.distance,base,far);obstacles(s,base);
  const key='hero'+(s.health===100?100:s.health>70?75:s.health>40?50:s.health>0?25:0);
  if(key!==heroKey){hero.clear();hero.add(models[key].root);heroKey=key;}
  const size=models[key].size;
  const scale=1.84*shown/size.x;
  hero.scale.setScalar(scale);
  hero.rotation.set(-s.angle*3.85,-s.vx*.055,0,'YXZ');
  const radius=Math.hypot(size.y*Math.cos(hero.rotation.x),size.z*Math.sin(hero.rotation.x))*.46*scale;
  hero.position.set(s.x,y+radius+s.jump,0);
  hero.visible=!s.dead;
  debris.update(dt,s.distance,base);
  camX=damp(camX,s.x,8,dt);
  kick=damp(kick,0,9,dt);
  const portrait=w<h,back=behind=(portrait?2:1.6)+camSize*(portrait?4.9:2.9);
  camera.fov=(portrait?65:51)+Math.min(9,Math.max(0,s.speed-10)*.38);
  camera.position.set(mode==='menu'&&w>740?-back*.35:camX,y+back*(.67+.065*Math.min(1,(camSize-.68)/3))+s.jump*.26+kick,back);
  camera.rotation.x=-.59+T.MathUtils.degToRad(camera.fov)*(portrait?.138:h<500?.14:.197);
  camera.rotation.y=-s.vx*.012;camera.rotation.z=reduced?0:-s.vx*.004;
  camera.updateProjectionMatrix();
  sun.position.set(s.x+20*far,18*far,2*far);sun.target.position.set(s.x,0,-7);
  gpu.render(scene,camera);
  canvas.dataset.triangles=gpu.info.render.triangles;
  canvas.dataset.damage=key;
  if(mode==='play'&&quality!=='high'){
   const now=performance.now();
    frames++;elapsed+=tick?Math.min(.4,(now-tick)/1000):0;tick=now;
   if(elapsed>=1.0){
    const fps=frames/elapsed;
    const next=T.MathUtils.clamp(ratio+(fps<32?-.14:fps>54?.08:0),Math.min(.65,cap),cap);
    if(next!==ratio){ratio=next;resize(w,h);gpu.render(scene,camera);}
    frames=elapsed=0;
   }
  }
 }
 return {resize,render,reset(){
  debris.clear();camX=kick=frames=elapsed=tick=0;camSize=shown=.68;run=null;
  for(const o of live.keys())release(o);
 },impact(o,hit,s){
  if(!reduced)kick=hit?.35:.085;
  if(hit&&!s.dead)return;
  const m=models[s.dead?'hero0':keyFor(o)];
  debris.burst(m,s.dead?'hero':keyFor(o),s.dead?s.x:o.x,s.distance+(s.dead?0:o.z),
   s.dead?1.84*s.size/m.width:scaleFor(o,m),s.dead?0:yaw(o),s.speed);
 }};
}


