import {mkdir,copyFile,readFile} from 'node:fs/promises';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../studio');
const src=resolve(root,'node_modules/three'),dst=resolve(root,'../vendor');
const seen=new Set();
async function include(name){
 if(seen.has(name))return;
 seen.add(name);
 const file=resolve(src,name);
 await mkdir(dirname(resolve(dst,name)),{recursive:true});
 await copyFile(file,resolve(dst,name));
 if(!name.endsWith('.js'))return;
 for(const m of (await readFile(file,'utf8')).matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g)){
  await include(relative(src,resolve(dirname(file),m[1])).replaceAll('\\','/'));
 }
}
for(const file of ['LICENSE','build/three.module.js','build/three.core.js',...['loaders/GLTFLoader.js','loaders/HDRLoader.js','loaders/KTX2Loader.js','libs/meshopt_decoder.module.js','libs/basis/basis_transcoder.js','libs/basis/basis_transcoder.wasm'].map(n=>'examples/jsm/'+n)])await include(file);


