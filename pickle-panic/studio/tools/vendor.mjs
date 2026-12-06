import {mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const files=['build/three.module.js','build/three.core.js','examples/jsm/controls/OrbitControls.js','examples/jsm/loaders/GLTFLoader.js','examples/jsm/loaders/RGBELoader.js','examples/jsm/utils/BufferGeometryUtils.js','examples/jsm/postprocessing/EffectComposer.js','examples/jsm/postprocessing/RenderPass.js','examples/jsm/postprocessing/ShaderPass.js','examples/jsm/postprocessing/Pass.js','examples/jsm/postprocessing/SSAOPass.js','examples/jsm/postprocessing/OutputPass.js','examples/jsm/shaders/CopyShader.js','examples/jsm/shaders/SSAOShader.js','examples/jsm/shaders/DepthLimitedBlurShader.js','examples/jsm/shaders/UnpackDepthRGBAShader.js','examples/jsm/shaders/OutputShader.js'];
files.push('examples/jsm/math/SimplexNoise.js','examples/jsm/shaders/ColorCorrectionShader.js');
const seen=new Set();
async function include(name){
 if(seen.has(name))return;seen.add(name);
 const src=resolve(root,'node_modules/three',name),dst=resolve(root,'vendor/three',name);
 await mkdir(dirname(dst),{recursive:true});await copyFile(src,dst);
 if(name.endsWith('.js')){
  const code=await readFile(src,'utf8');
  for(const match of code.matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g)){
   const rel=resolve(dirname(src),match[1]).slice(resolve(root,'node_modules/three').length+1).replaceAll('\\','/');
   await include(rel);
  }
 }
}
for(const name of files)await include(name);
await copyFile(resolve(root,'node_modules/three/LICENSE'),resolve(root,'vendor/three/LICENSE'));
console.log('Vendored Three.js and local addon dependencies');
