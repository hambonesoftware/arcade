import {readFile,readdir,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import validator from 'gltf-validator';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const manifest=JSON.parse(await readFile(resolve(root,'asset-manifest.json'),'utf8'));
const reports=[];
for(const name of (await readdir(resolve(root,'assets/models'))).filter(x=>x.endsWith('.glb')).sort()){
 const bytes=await readFile(resolve(root,'assets/models',name));
 const result=await validator.validateBytes(new Uint8Array(bytes),{uri:name,maxIssues:100});
 if(result.issues.numErrors)console.error(name,JSON.stringify(result.issues.messages.filter(m=>m.severity===0).slice(0,4)));
 const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
 const triangles=gltf.meshes.reduce((sum,m)=>sum+m.primitives.reduce((s,p)=>s+(p.indices!==undefined?gltf.accessors[p.indices].count:gltf.accessors[p.attributes.POSITION].count)/3,0),0);
 const tier=name.includes('-desktop')?'desktop':name.includes('-mobile')?'mobile':name.includes('-distant')?'distant':'collision';
 const record=manifest.assets.find(a=>name.startsWith(a.id+'-'));
 assert.ok(record,'Unrecorded asset '+name);assert.equal(record.license,'CC0-1.0');
 const variants=Object.values(record.processed.variants);
 const variant=variants.find(v=>v.file.endsWith('/'+name));
 if(variant){assert.equal(bytes.length,variant.bytes,name+' stale size');assert.equal(triangles,variant.triangles,name+' stale polygon count');}
 const row={name,bytes:bytes.length,triangles,tier,sha256:createHash('sha256').update(bytes).digest('hex'),errors:result.issues.numErrors,warnings:result.issues.numWarnings,messages:result.issues.messages};
 reports.push(row);console.log(name,triangles,'triangles',row.errors,'errors',row.warnings,'warnings');
}
await mkdir(resolve(root,'evidence'),{recursive:true});
await writeFile(resolve(root,'evidence/asset-validation.json'),JSON.stringify({validator:'Khronos glTF Validator '+validator.version(),reports},null,2)+'\n');
assert.equal(reports.reduce((s,r)=>s+r.errors,0),0,'Invalid exported GLB');
assert.ok(reports.length>=36,'Expected all runtime and collision variants');
for(const record of manifest.assets){
 const v=record.processed.variants;
 const desktop=v.desktop||v['100-desktop'],mobile=v.mobile||v['100-mobile'],distant=v.distant||v['100-distant'];
 assert.ok(desktop.triangles>=mobile.triangles&&mobile.triangles>=distant.triangles,'LOD ordering '+record.id);
 assert.equal(desktop.missingUV.length,0,'Missing UV '+record.id);
}
console.log('All acquired runtime GLBs validated.');
