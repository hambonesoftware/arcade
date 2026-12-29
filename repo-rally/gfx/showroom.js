import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {reflection} from './weather.js';

// Where the car stands while you shop: five rooms modelled and lit in Blender, with the light
// baked in (tools/build_showrooms.py). The shutters are down, so a room can be any size inside.
// One room is kept at a time. `key` and `fill` light the car to match the room it is in, `gain`
// is how brightly the baked picture is shown, `shine` how much of a mirror the floor is, `clean`
// how much of the street's golden grade is dropped, and `glow` how bright a thing must be to bloom.
const ROOMS={
 plaza:{key:'#ffc48e',power:2.3,sky:'#ffd9b8',ground:'#6b4a38',fill:.8,gain:3.7,shine:.34,clean:.35,glow:1.6},
 beach:{key:'#ffe0c4',power:2.6,sky:'#8ff2ea',ground:'#3c4a48',fill:.8,gain:3.1,shine:.36,clean:.7,glow:1.6},
 orchard:{key:'#ffcf96',power:3.0,sky:'#ffdca8',ground:'#6e4f34',fill:.8,gain:3.1,shine:.10,clean:.2,glow:1.6},
 cliff:{key:'#ffcb98',power:2.6,sky:'#9fd6ff',ground:'#4a4560',fill:.8,gain:3.2,shine:.42,clean:.8,glow:1.4},
 airport:{key:'#ffffff',power:2.9,sky:'#f2f8ff',ground:'#aab4bb',fill:1.7,gain:2.2,shine:.40,clean:1,glow:3}
};
// Strip lights and signs come on one after another; the neon stutters.
const flicker=(t,seed)=>t<0?0:t>.55?1:(Math.sin(t*61+seed*5)>.1+.9*(1-t/.55)?.9:.12);

export function makeShowroom(parent,renderer,pmrem){
 const loader=new GLTFLoader();
 let current=null,asked='';
 const mirrorK={value:0};
 // The floor near the car shows its reflection: a low-angle mirror, softened with distance.
 function shiny(material){
  material.onBeforeCompile=s=>{
   Object.assign(s.uniforms,{tMirror:reflection.tMirror,uInvRes:reflection.uInvRes,uMirrorOn:reflection.uMirrorOn,uShine:mirrorK});
   s.fragmentShader='uniform sampler2D tMirror;uniform vec2 uInvRes;uniform float uMirrorOn,uShine;\n'+
    s.fragmentShader.replace('#include <opaque_fragment>',`
if(uMirrorOn>.5){
 vec2 at=gl_FragCoord.xy*uInvRes;
 float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
 vec4 seen=vec4(0.);
 for(int i=0;i<6;i++)seen+=texture2D(tMirror,at+vec2((n-.5)*.0025,(float(i)+n*.7-2.8)*.0036));
 seen/=6.;
 outgoingLight=mix(outgoingLight,min(seen.rgb,vec3(4.)),min(.85,seen.a*uShine));
}
#include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>'showroom';
  return material;
 }
 function drop(room){
  room.group.removeFromParent();
  room.group.traverse(o=>{if(o.isMesh)o.geometry.dispose();});
  for(const m of room.materials){m.map?.dispose();m.dispose();}
  room.probe?.dispose();
 }
 // What the car's paint reflects: the room itself, with softboxes where the camera never looks.
 function capture(group){
  if(!pmrem)return null;
  const set=new THREE.Scene(),at=group.parent;
  const panel=(x,y,z,w,h,l,c)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,l),new THREE.MeshBasicMaterial({color:new THREE.Color(c,c,c),side:THREE.DoubleSide}));m.position.set(x,y,z);set.add(m);};
  panel(1.3,4.2,-.4,1.2,.05,7.5,20);panel(-2.2,4.4,.6,.7,.05,6,11);panel(4.6,1.5,-1.5,.05,1.7,6,3.6);panel(-.6,2.0,-7,5.5,1.1,.05,3.2);
  group.position.y=-.6;set.add(group);
  const probe=pmrem.fromScene(set,.02,.1,60);
  group.position.y=0;at.add(group);
  return probe;
 }
 function load(zone){
  if(asked===zone)return;
  asked=zone;
  loader.loadAsync(new URL('../assets/showrooms/'+zone+'.glb',import.meta.url).href).then(({scene})=>{
   if(asked!==zone)return;
   if(current)drop(current);
   const look=ROOMS[zone],room={zone,look,group:scene,materials:[],lamps:[],baked:[]};
   scene.name='Showroom '+zone;
   scene.traverse(o=>{
    if(!o.isMesh)return;
    const from=o.material,glows=from.emissive&&from.emissive.r+from.emissive.g+from.emissive.b>0&&!from.map;
    const m=new THREE.MeshBasicMaterial({map:from.map||null,fog:false});
    if(from.map)from.map.anisotropy=4;
    if(glows)room.lamps.push({m,color:from.emissive.clone().multiplyScalar(Math.min(6,from.emissiveIntensity)),neon:/Neon|Aqua|Pink|RedL|Marquee|Halo|Cool/.test(from.name),seed:room.lamps.length});
    else{room.baked.push(m);if(from.name==='Shine')shiny(m);m.color.setScalar(look.gain);}
    o.material=m;room.materials.push(m);
    o.castShadow=o.receiveShadow=false;o.userData.noAO=true;
   });
   parent.add(scene);
   for(const {m,color} of room.lamps)m.color.copy(color);
   room.probe=capture(scene);
   scene.visible=false;
   current=room;
  }).catch(e=>{asked='';console.warn('Showroom unavailable',zone,e);});
 }
 return {
  load,
  // `sec` counts from the car rolling in. Returns the room's light for the car, or null.
  show(zone,sec){
   if(current)current.group.visible=current.zone===zone;
   if(!zone||current?.zone!==zone)return null;
   const {look,lamps,baked}=current;
   const up=THREE.MathUtils.smoothstep(sec,.30,.42)*.45+THREE.MathUtils.smoothstep(sec,.62,.74)*.55,level=.05+.95*up;
   for(const m of baked)m.color.setScalar(look.gain*level);
   for(const {m,color,neon,seed} of lamps)m.color.copy(color).multiplyScalar(neon?flicker(sec-.85-(seed%3)*.14,seed):.04+.96*THREE.MathUtils.smoothstep(sec,.28+(seed%2)*.32,.34+(seed%2)*.32));
   mirrorK.value=look.shine;
   return {...look,level,probe:current.probe};
  }
 };
}
