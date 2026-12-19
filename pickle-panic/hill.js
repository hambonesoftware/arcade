import * as T from 'three';

export function height(x,d){
 const edge=Math.max(0,Math.abs(x)-11);
 return -.17*d+.48*Math.sin(.066*d)+.11*Math.sin(.44*x+.1*d)
   +Math.min(edge*.35,10)*(1+.55*Math.sin(.13*x+.052*d)+.42*Math.cos(.15*d));
}

export async function surface(){
 const loader=new T.TextureLoader().setPath('./assets/hill/');
 async function set(id){
  return Promise.all(['Diffuse','nor_gl','Rough'].map(async (name,i)=>{
   const t=await loader.loadAsync(id+'-'+name+'.jpg');
   t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=2;
   if(!i)t.colorSpace=T.SRGBColorSpace;
   return t;
  }));
 }
 const [[map,normalMap,roughnessMap],soil]=await Promise.all([set('grass_path_2'),set('brown_mud_leaves_01')]);
 const mat=new T.MeshStandardMaterial({map,normalMap,roughnessMap,normalScale:new T.Vector2(.72,.72)});
 mat.onBeforeCompile=s=>{
  for(const [i,k] of ['earth','bumpEarth','roughEarth'].entries())s.uniforms[k]={value:soil[i]};
  s.fragmentShader='uniform sampler2D earth,bumpEarth,roughEarth;\n'+s.fragmentShader
   .replace('#include <map_fragment>',`#include <map_fragment>
    float x=vMapUv.x*4., d=vMapUv.y*4.;
    float edge=abs(x+.32*sin(d*.45)+.1*sin(d*2.));
    float path=1.-smoothstep(.52,1.86,abs(edge-3.9*floor(edge/3.9+.5)));
    float blend=(.04+.76*path)*(1.-smoothstep(9.,11.,edge));
    diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.86,1.09,.73),texture2D(earth,vMapUv*.83).rgb,blend);`)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,texture2D(roughEarth,vMapUv*.83).g,blend);`)
   .replace('#include <normal_fragment_maps>',T.ShaderChunk.normal_fragment_maps.replace(/texture2D\( normalMap, vNormalMapUv \)/g,'mix(texture2D(normalMap,vNormalMapUv),texture2D(bumpEarth,vMapUv*.83),blend)'));
 };
 return mat;
}

// Keep the same strips and instance buffers as the camera passes each boundary.
export function makeHill(scene,models,material,low){
 const strips=[],length=32, count=low?6:8;
 const random=n=>T.MathUtils.euclideanModulo(Math.sin(n*78.233)*43758.5453,1);
 function fill(strip,id){
  strip.segment=id;
  const start=id*length, {position:p,uv}=strip.land.geometry.attributes;
  for(let i=0;i<p.count;i++){
   const x=(32-i%65)*1.8,d=start+Math.floor(i/65)*2;
   p.setXYZ(i,x,height(x,d),start-d);uv.setXY(i,x/4,d/4);
  }
  p.needsUpdate=uv.needsUpdate=true;
  strip.land.geometry.computeVertexNormals();strip.land.geometry.computeBoundingSphere();
  for(const batch of strip.batches.values())for(const mesh of batch)mesh.count=0;
  function plant(key,x,z,width,turn=0,sink=.025){
   const model=models[key],scale=width/model.width;
   if(!strip.batches.has(key)){
    const batch=[];
    model.root.traverse(m=>{
     if(!m.isMesh)return;
     const inst=new T.InstancedMesh(m.geometry,m.material,key==='grass'?72:16);
     inst.count=0;inst.userData.local=m.matrixWorld.clone();
     inst.receiveShadow=true;inst.castShadow=key!=='grass';
     strip.add(inst);batch.push(inst);
    });
    strip.batches.set(key,batch);
   }
   const matrix=new T.Matrix4().makeRotationY(turn).scale(new T.Vector3(scale,scale,scale));
   matrix.setPosition(x,height(x,start+z)-sink,-z);
   for(const mesh of strip.batches.get(key)){
    mesh.setMatrixAt(mesh.count++,new T.Matrix4().multiplyMatrices(matrix,mesh.userData.local));
   }
  }
  for(const sign of [-1,1]){
   const seed=id*99+sign*33;
   for(let i=0;i<4;i++){
    const z=i*8+random(seed+i)*5,d=start+z;
    if(d<160){
     plant('treeFar',sign*(14+random(seed+i)*6),z,5+random(seed-i)*3,i,.27);
     if(!low||i%2===0)plant('plant',sign*11.4,z,1.1);
     plant('fence',sign*12.5,z,3,Math.PI/2);
    }else if(d<380){
     if(i%2===0){
      plant('houseFar',sign*20,z,10,-sign*Math.PI/2,.7);
      plant('mail',sign*11.5,z,.65,-sign*Math.PI/2);
     }else plant('treeFar',sign*14,z,5,i,.28);
    }else if(d<680){
     if(!i)plant(sign===1?'barnFar':'tractor',sign*18,z,sign===1?13:4,-sign*.9,.4);
     else plant('fence',sign*12,z,3,Math.PI/2);
    }else{
     plant('rockFar',sign*(16+random(seed+i)*8),z,6+random(i+seed)*6,i,1.8);
     if(!i&&sign>0)plant('towerFar',29,z,9,0,2);
    }
    if(i%(low?4:2)===0)plant('treeFar',sign*(27+random(i+seed)*12),z,10+random(seed-i)*6,i,1.4);
   }
   for(let i=0;i<(low?8:18);i++){
    const z=random(seed+i*3)*32;
    plant('grass',sign*(10.2+random(seed-i)*3),z,.55+random(seed+i)*.85,i);
   }
  }
  for(const batch of strip.batches.values())for(const mesh of batch){
   mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
  }
 }
 for(let i=0;i<count;i++){
  const strip=new T.Group();
  strip.batches=new Map();
  strip.land=new T.Mesh(new T.PlaneGeometry(1,1,64,16),material);
  strip.land.receiveShadow=true;strip.add(strip.land);scene.add(strip);strips.push(strip);
 }
 return (distance,base)=>{
  const first=Math.floor(distance/length)-1;
  for(let id=first;id<first+count;id++){
   const strip=strips[T.MathUtils.euclideanModulo(id,count)];
   if(strip.segment!==id)fill(strip,id);
   strip.position.set(0,-base,distance-id*length);
   for(const [key,batch] of strip.batches)for(const mesh of batch){
    mesh.visible=mesh.count>0&&strip.position.z>-(key==='grass'?32:key==='plant'?20:low?57:114);
    mesh.castShadow=!low&&key!=='grass'&&strip.position.z>-22;
   }
  }
 };
}



