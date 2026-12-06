import {readdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
async function walk(dir){const out=[];for(const e of await readdir(resolve(root,dir),{withFileTypes:true})){const p=dir+'/'+e.name;if(e.isDirectory())out.push(...await walk(p));else out.push(p);}return out;}
const files=['index.html','studio.js','studio.css','asset-manifest.json','asset-research.json','manifest.webmanifest','icon.svg','sw.js','CREDITS.txt','review.html','review.js',...await walk('assets'),...await walk('vendor'),...await walk('icons'),...await walk('evidence')].sort();
const hash=createHash('sha256');for(const file of files){hash.update(file);hash.update(await readFile(resolve(root,file)));}
await writeFile(resolve(root,'offline-files.json'),JSON.stringify({version:hash.digest('hex').slice(0,20),files},null,2)+'\n');
console.log('Offline lab file catalog:',files.length,'files');
