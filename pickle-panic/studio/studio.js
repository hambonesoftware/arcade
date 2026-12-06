import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {SSAOPass} from 'three/addons/postprocessing/SSAOPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';

const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const catalog=[
 {id:'hero-pickle',name:'Hero pickle',title:'The hero pickle.',category:'ORGANIC SURFACES',subtitle:'Real scanned geometry. Brined material treatment.'},
 {id:'wooden_crate_01',name:'Weathered crate',title:'Grain & joinery.',category:'WEATHERED TIMBER',subtitle:'Individual boards. Worn edges. Acquired PBR materials.'},
 {id:'planter_pot_clay',name:'Terracotta pot',title:'Fired earth.',category:'CERAMIC SURFACES',subtitle:'Weathered clay, chipped glaze, a thick rolled rim.'},
 {id:'metal_trash_can',name:'Metal trash can',title:'Metal, weathered.',category:'GALVANIZED METAL',subtitle:'Ribbed sheet metal, edge wear and varied reflections.'},
 {id:'boulder_01',name:'Natural boulder',title:'A study in stone.',category:'SCANNED MINERALS',subtitle:'Photogrammetry geometry and natural mineral detail.'},
 {id:'potted_plant_02',name:'Potted plant',title:'Living silhouettes.',category:'BOTANICAL FORMS',subtitle:'Layered foliage and branching geometry with PBR surfaces.'},
 {id:'contact-sheet',name:'Contact sheet',title:'The first collection.',category:'ACQUIRED ASSET REVIEW',subtitle:'Consistent lighting and framing. Each object fitted to its study area.'}
];
const environments=[
 {id:'studio',name:'Neutral studio',file:'studio_small_09',key:3,fill:.7,intensity:.65,color:0xfff4e2,pos:[-3,5,4],background:0xe4e4d9,exposure:1},
 {id:'daylight',name:'Outdoor daylight',file:'kloofendal_48d_partly_cloudy_puresky',key:3.5,fill:.7,intensity:.45,color:0xfff5df,pos:[-4,6,2],background:0xdce3df,exposure:1},
 {id:'overcast',name:'Overcast',file:'overcast_soil_puresky',key:.7,fill:.5,intensity:.8,color:0xf0f5ff,pos:[-3,6,4],background:0xe0e4e3,exposure:1.1},
 {id:'golden',name:'Golden hour',file:'qwantani_dusk_2_puresky',key:4,fill:.35,intensity:.5,color:0xffca82,pos:[-5,2,2],background:0xe3daca,exposure:1},
 {id:'indoor',name:'Indoor overhead',file:'small_empty_room_1',key:3,fill:.35,intensity:.7,color:0xffedca,pos:[0,6,1],background:0xdfdfd4,exposure:1}
];
const descriptions={100:'Intact scanned surface with a wet clearcoat.',75:'Shallow abrasion removes actual skin geometry.',50:'Deep cut changes the silhouette and exposes flesh.',25:'Large missing section with a second angled wound.',0:'Five separate, capped pieces cut from the source scan.'};
const isMobile=matchMedia('(max-width:600px)').matches||matchMedia('(pointer:coarse)').matches;
const state={asset:params.get('asset')||'hero-pickle',environment:params.get('light')||'studio',lod:params.get('lod')||(isMobile?'mobile':'desktop'),damage:Number(params.get('damage')??100),display:'beauty',quality:'auto',ready:false,frames:[],pixelRatio:Math.min(devicePixelRatio,isMobile?1.25:1.75),loadSerial:0,envSerial:0};
let renderer,scene,camera,controls,root,composer,ssao,key,fill,manifest,currentAsset,modelStats,envTarget;
const gltf=new GLTFLoader(),hdr=new RGBELoader();
const textureProperties=['map','normalMap','roughnessMap','metalnessMap','aoMap','clearcoatMap','clearcoatNormalMap','clearcoatRoughnessMap','emissiveMap'];
let originalMaterials=new Map(),inspectionMaterials=[];
function fail(error){console.error(error);$('loading').hidden=true;$('error').hidden=false;$('error').textContent='The rendering study could not load: '+error.message;state.error=error.message;}
function disposeObject(object){
 const textures=new Set(),materials=new Set(),geometries=new Set();
 object.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);for(const m of [].concat(o.material)){materials.add(m);for(const p of textureProperties)if(m[p])textures.add(m[p]);}}});
 for(const g of geometries)g.dispose();for(const m of materials)m.dispose();
 for(const t of textures){t.dispose();t.source?.data?.close?.();}
}
function restoreMaterials(){if(!root)return;root.traverse(o=>{if(o.isMesh&&originalMaterials.has(o))o.material=originalMaterials.get(o);});for(const m of inspectionMaterials)m.dispose();inspectionMaterials=[];}
function applyDisplay(){
 restoreMaterials();
 root.traverse(o=>{if(!o.isMesh)return;
  const mats=[].concat(originalMaterials.get(o));
  for(const m of mats)m.roughness=(m.userData.originalRoughness??1)*Number($('roughness').value);
  if(state.display==='beauty'){o.material=originalMaterials.get(o);return;}
  const replacements=mats.map(m=>{
   let result;
   if(state.display==='normal')result=new THREE.MeshNormalMaterial({side:m.side});
   else if(state.display==='clay')result=new THREE.MeshStandardMaterial({color:0xbdbdb0,roughness:.65,side:m.side});
   else if(state.display==='wireframe')result=new THREE.MeshBasicMaterial({color:0x38492e,wireframe:true});
   else{
    const prop={baseColor:'map',roughness:'roughnessMap',normalMap:'normalMap',aoMap:'aoMap'}[state.display];
    result=new THREE.MeshBasicMaterial({map:m[prop]||null,color:m[prop]?0xffffff:0x999999,side:m.side,toneMapped:false});
    if(m[prop]&&(state.display==='roughness'||state.display==='aoMap')){
     const channel=state.display==='roughness'?'g':'r';
     result.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`diffuseColor *= vec4(vec3(texture2D(map, vMapUv).${channel}), 1.0);`);};
     result.customProgramCacheKey=()=>`inspect-${channel}`;
    }
   }
   inspectionMaterials.push(result);return result;
  });
  o.material=Array.isArray(originalMaterials.get(o))?replacements:replacements[0];
 });
}
function frameCamera(contact=false){
 const box=new THREE.Box3().setFromObject(root),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
 const fov=THREE.MathUtils.degToRad(camera.fov),fit=Math.max(size.y,size.x/camera.aspect);
 const distance=fit/(2*Math.tan(fov/2))*(contact?1.35:1.65)+size.z*.4;
 const direction=contact?new THREE.Vector3(0,.5,1):new THREE.Vector3(1,.68,1.4);
 direction.normalize();
 camera.position.copy(center).addScaledVector(direction,Math.max(distance,2.4));
 controls.target.copy(center);controls.target.y=Math.max(.3,center.y+(contact?-.07:size.y*.15));
 controls.minDistance=.25;controls.maxDistance=25;controls.update();
}
function fitObject(object,targetSize){
 const box=new THREE.Box3().setFromObject(object),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
 object.position.sub(new THREE.Vector3(center.x,box.min.y,center.z));
 const holder=new THREE.Group();holder.add(object);holder.scale.setScalar(targetSize/Math.max(size.x,size.y,size.z));return holder;
}
async function loadAsset(){
 state.ready=false;const serial=++state.loadSerial;$('loading').hidden=false;$('loading').textContent='Loading acquired geometry & PBR maps…';
 const contact=state.asset==='contact-sheet';document.body.classList.toggle('contact',contact);
 const nextRoot=new THREE.Group();const wanted=contact?catalog.slice(0,6):[catalog.find(a=>a.id===state.asset)||catalog[0]];
 state.asset=contact?'contact-sheet':wanted[0].id;
 let totalBytes=0,triangles=0;
 try{
  for(let i=0;i<wanted.length;i++){
   const item=wanted[i],record=manifest.assets.find(a=>a.id===item.id);
   const variant=record.processed.variants[item.id==='hero-pickle'?`${state.damage}-${state.lod}`:state.lod];
   const loaded=await gltf.loadAsync(variant.file);
   if(serial!==state.loadSerial){disposeObject(loaded.scene);disposeObject(nextRoot);return;}
   loaded.scene.traverse(o=>{if(!o.isMesh)return;o.castShadow=true;o.receiveShadow=true;
    for(const mat of [].concat(o.material)){
     mat.userData.originalRoughness=mat.roughness;
     for(const p of textureProperties)if(mat[p])mat[p].anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);
    }
   });
   const fitted=fitObject(loaded.scene,contact?1.5:2.8);
   if(contact)fitted.position.set((i%3-1)*2.4,0,(Math.floor(i/3)-.5)*2.45);
   nextRoot.add(fitted);totalBytes+=variant.bytes;triangles+=variant.triangles;
   if(!contact){currentAsset=record;modelStats=variant;}
  }
  restoreMaterials();if(root){scene.remove(root);disposeObject(root);}root=nextRoot;scene.add(root);originalMaterials=new Map();
  root.traverse(o=>{if(o.isMesh)originalMaterials.set(o,o.material);});
  applyDisplay();frameCamera(contact);updateLabels(totalBytes,triangles);resize();renderer.shadowMap.needsUpdate=true;
  state.ready=true;$('loading').hidden=true;state.loadedAt=performance.now();state.frames=[];
 }catch(e){disposeObject(nextRoot);if(serial===state.loadSerial)fail(e);}
}
function updateLabels(bytes,triangles){
 const item=catalog.find(a=>a.id===state.asset),index=catalog.indexOf(item)+1;
 $('studyNo').textContent=`STUDY ${String(index).padStart(3,'0')} / ${item.category}`;
 $('assetTitle').textContent=item.title;$('assetSubtitle').textContent=item.subtitle;
 $('triangles').textContent=triangles.toLocaleString()+' triangles';
 $('damageSection').hidden=state.asset!=='hero-pickle';
 $('damageDescription').textContent=descriptions[state.damage];
 $('fileSize').textContent=(bytes/1024/1024).toFixed(2)+' MiB';
 $('textureSize').textContent={desktop:'2048 px',mobile:'1024 px',distant:'512 px'}[state.lod];
 $('sourceName').textContent=state.asset==='contact-sheet'?'Six acquired CC0 models':typeof currentAsset.creator==='string'?currentAsset.creator:Object.keys(currentAsset.creator).join(' / ');
 $('dimensions').textContent=state.asset==='contact-sheet'?'Individual study fit':modelStats.dimensionsMeters.map(v=>(v*100).toFixed(1)).join(' × ')+' cm';
 $('sourceLink').href=state.asset==='contact-sheet'?'asset-manifest.json':currentAsset.source;
 $('qualification').textContent=state.asset==='hero-pickle'?currentAsset.qualification:state.asset==='contact-sheet'?'Objects are fitted individually for inspection; this is not a physical-scale layout.':'Acquired source PBR materials. Runtime geometry and textures processed in Blender.';
 document.querySelectorAll('#assets button').forEach(b=>b.classList.toggle('active',b.dataset.id===state.asset));
 document.querySelectorAll('#damage button').forEach(b=>b.classList.toggle('active',Number(b.dataset.value)===state.damage));
}
async function lightEnvironment(){
 const serial=++state.envSerial;
 const spec=environments.find(e=>e.id===state.environment)||environments[0];state.environment=spec.id;
 const texture=await hdr.loadAsync(`assets/environments/${spec.file}.hdr`);
 if(serial!==state.envSerial){texture.dispose();return;}
 const pmrem=new THREE.PMREMGenerator(renderer),next=pmrem.fromEquirectangular(texture);pmrem.dispose();texture.dispose();
 scene.environment=next.texture;if(envTarget)envTarget.dispose();envTarget=next;
 scene.environmentIntensity=spec.intensity;scene.background=new THREE.Color(spec.background);
 key.color.setHex(spec.color);key.position.set(...spec.pos);key.intensity=spec.key;fill.intensity=spec.fill;
 renderer.shadowMap.needsUpdate=true;
 renderer.toneMappingExposure=spec.exposure;$('exposure').value=spec.exposure;$('exposureValue').textContent=spec.exposure.toFixed(2);
 $('key').value=spec.key;$('keyValue').textContent=spec.key.toFixed(1);
 document.querySelectorAll('#environments button').forEach(b=>b.classList.toggle('active',b.dataset.id===state.environment));
 state.lightingReady=true;
}
function resize(){
 if(!renderer)return;const w=$('view').clientWidth,h=$('view').clientHeight;if(!w||!h)return;
 renderer.setPixelRatio(state.pixelRatio);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
 composer.setPixelRatio(state.pixelRatio);composer.setSize(w,h);
 $('resolution').textContent=`${Math.round(w*state.pixelRatio)} × ${Math.round(h*state.pixelRatio)}`;
}
function quality(){
 const q=$('quality').value;state.quality=q;
 const preset={high:[Math.min(2,devicePixelRatio),2048],balanced:[Math.min(1.25,devicePixelRatio),1024],mobile:[1,512],auto:[Math.min(devicePixelRatio,isMobile?1.25:1.75),isMobile?1024:2048]}[q];
 state.pixelRatio=preset[0];key.shadow.mapSize.setScalar(preset[1]);key.shadow.map?.dispose();key.shadow.map=null;
 renderer.shadowMap.needsUpdate=true;
 resize();state.frames=[];
}
function ui(){
 for(const item of catalog){const b=document.createElement('button');b.dataset.id=item.id;b.innerHTML=`<small>${String(catalog.indexOf(item)+1).padStart(2,'0')}</small><b>${item.name}</b><small>${item.id==='contact-sheet'?'SIX OBJECTS':'ACQUIRED · CC0'}</small><em>↗</em>`;b.onclick=()=>{state.asset=item.id;loadAsset();};$('assets').append(b);}
 for(const env of environments){const b=document.createElement('button');b.dataset.id=env.id;b.textContent=env.name;b.onclick=()=>{state.environment=env.id;state.lightingReady=false;lightEnvironment().catch(fail);};$('environments').append(b);}
 for(const value of [100,75,50,25,0]){const b=document.createElement('button');b.textContent=value+'%';b.dataset.value=value;b.onclick=()=>{state.damage=value;loadAsset();};$('damage').append(b);}
 $('exposure').oninput=()=>{renderer.toneMappingExposure=Number($('exposure').value);$('exposureValue').textContent=renderer.toneMappingExposure.toFixed(2);};
 $('key').oninput=()=>{key.intensity=Number($('key').value);$('keyValue').textContent=key.intensity.toFixed(1);};
 $('envRotation').oninput=()=>{scene.environmentRotation.y=THREE.MathUtils.degToRad(Number($('envRotation').value));$('envRotationValue').textContent=$('envRotation').value+'°';};
 $('roughness').oninput=()=>{$('roughnessValue').textContent=Number($('roughness').value).toFixed(2);applyDisplay();};
 $('lod').value=state.lod;$('lod').onchange=()=>{state.lod=$('lod').value;loadAsset();};
 $('display').onchange=()=>{state.display=$('display').value;applyDisplay();};
 $('quality').onchange=quality;
 $('resetCamera').onclick=()=>frameCamera(state.asset==='contact-sheet');
 $('rotate').onclick=()=>{controls.autoRotate=!controls.autoRotate;$('rotate').setAttribute('aria-pressed',String(controls.autoRotate));};
 $('clean').onclick=()=>{document.body.classList.toggle('clean');$('clean').setAttribute('aria-pressed',String(document.body.classList.contains('clean')));resize();};
 $('toggleInspector').onclick=()=>{const collapsed=$('inspectorBody').hidden;$('inspectorBody').hidden=!collapsed;$('inspectorBody').style.display=collapsed?'':'none';$('toggleInspector').textContent=collapsed?'−':'+';$('toggleInspector').setAttribute('aria-expanded',String(collapsed));};
 $('offline').onclick=installOffline;
 if(params.has('clean'))document.body.classList.add('clean');
}
async function installOffline(){
 if(!('serviceWorker' in navigator)){$('offlineStatus').textContent='Offline caching unavailable in this browser.';return;}
 $('offline').disabled=true;$('offlineStatus').textContent='Preparing offline download…';
 try{
  const registration=await navigator.serviceWorker.register('./sw.js',{scope:'./'});
  const pending=registration.installing||registration.waiting;
  if(pending&&pending.state!=='activated')await new Promise((resolve,reject)=>pending.addEventListener('statechange',()=>{
   if(pending.state==='activated')resolve();if(pending.state==='redundant')reject(Error('Offline worker activation failed'));
  }));
  if(navigator.serviceWorker.controller?.scriptURL!==registration.active?.scriptURL)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
  const channel=new MessageChannel();
  channel.port1.onmessage=e=>{const d=e.data;$('offlineStatus').textContent=d.error?'Download failed: '+d.error:d.done?'Lab downloaded. Ready offline.':`Downloading ${d.completed} / ${d.total}`;if(d.error||d.done)$('offline').disabled=false;};
  registration.active.postMessage({type:'DOWNLOAD'},[channel.port2]);
 }catch(error){$('offlineStatus').textContent=error.message;$('offline').disabled=false;}
}
async function init(){
 manifest=await fetch('asset-manifest.json').then(r=>{if(!r.ok)throw Error('Missing asset manifest');return r.json();});
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:isMobile?'default':'high-performance'});
 renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
 renderer.shadowMap.enabled=true;
 renderer.shadowMap.type=!isMobile&&renderer.extensions.has('EXT_color_buffer_float')?THREE.VSMShadowMap:THREE.PCFSoftShadowMap;
 renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
 $('view').append(renderer.domElement);
 scene=new THREE.Scene();scene.background=new THREE.Color(0xe4e4d9);
 camera=new THREE.PerspectiveCamera(32,1,.01,80);
 controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.075;controls.maxPolarAngle=Math.PI*.49;controls.autoRotateSpeed=.7;
 key=new THREE.DirectionalLight(0xfff4e2,3);key.castShadow=true;key.shadow.mapSize.set(2048,2048);
 key.shadow.camera.left=-6;key.shadow.camera.right=6;key.shadow.camera.top=6;key.shadow.camera.bottom=-6;
 key.shadow.camera.near=.2;key.shadow.camera.far=25;key.shadow.normalBias=.008;key.shadow.bias=-.0001;key.shadow.radius=4;key.shadow.blurSamples=8;
 scene.add(key);fill=new THREE.HemisphereLight(0xf4f5e9,0x797967,.7);scene.add(fill);
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:0xc9cbbd,roughness:.88,metalness:0}));ground.rotation.x=-Math.PI/2;ground.position.y=-.008;ground.receiveShadow=true;scene.add(ground);
 composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));ssao=new SSAOPass(scene,camera,1,1,16);
 ssao.kernelRadius=.15;ssao.minDistance=.001;ssao.maxDistance=.12;ssao.enabled=false;
 composer.addPass(ssao);composer.addPass(new OutputPass());
 $('ao').disabled=!renderer.capabilities.isWebGL2;$('ao').onchange=()=>{ssao.enabled=$('ao').checked;};
 ui();quality();new ResizeObserver(resize).observe($('view'));
 await Promise.all([loadAsset(),lightEnvironment()]);
 let last=performance.now(),sampleTime=last,adaptTime=last,frames=0,hidden=false;
 document.addEventListener('visibilitychange',()=>{hidden=document.hidden;last=performance.now();});
 renderer.setAnimationLoop(now=>{
  if(hidden)return;const delta=now-last;last=now;controls.update();
  if(ssao.enabled)composer.render();else renderer.render(scene,camera);
  if(state.ready&&state.lightingReady&&delta>0){state.frames.push(delta);if(state.frames.length>1800)state.frames.shift();frames++;}
  if(now-sampleTime>750){$('fps').textContent=Math.round(frames*1000/(now-sampleTime));$('draws').textContent=renderer.info.render.calls+' draws';frames=0;sampleTime=now;}
  if(state.quality==='auto'&&now-adaptTime>4000&&state.frames.length>60){
   const recent=state.frames.slice(-120),mean=recent.reduce((a,b)=>a+b,0)/recent.length;
   let ratio=state.pixelRatio;if(mean>36)ratio=Math.max(.65,ratio-.15);else if(mean<19)ratio=Math.min(isMobile?1.5:2,devicePixelRatio,ratio+.1);
   if(Math.abs(ratio-state.pixelRatio)>.01){state.pixelRatio=ratio;resize();}adaptTime=now;
  }
 });
 window.studio={state,renderer,scene,camera,controls,manifest,
  async select(asset,light=state.environment,damage=state.damage,lod=state.lod){state.asset=asset;state.environment=light;state.damage=damage;state.lod=lod;$('lod').value=lod;await Promise.all([loadAsset(),lightEnvironment()]);},
  view(angle){const target=controls.target.clone(),distance=camera.position.distanceTo(target);camera.position.set(target.x+Math.sin(angle)*distance,target.y+distance*.38,target.z+Math.cos(angle)*distance);controls.update();},
  measurements(){const f=state.frames.filter(x=>x>0).slice().sort((a,b)=>a-b),mean=f.reduce((a,b)=>a+b,0)/f.length;
   const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
   return {asset:state.asset,environment:state.environment,lod:state.lod,damage:state.damage,samples:f.length,
    meanFrameMS:mean,p50FrameMS:f[Math.floor(f.length*.5)],p95FrameMS:f[Math.floor(f.length*.95)],fps:1000/mean,
    viewport:[$('view').clientWidth,$('view').clientHeight],drawingBuffer:renderer.getDrawingBufferSize(new THREE.Vector2()).toArray(),pixelRatio:state.pixelRatio,
    drawCalls:renderer.info.render.calls,renderedTriangles:renderer.info.render.triangles,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
    userAgent:navigator.userAgent,ssao:ssao.enabled,quality:state.quality};}}
}
init().catch(fail);
