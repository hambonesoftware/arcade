import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep,dirname,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.glb':'model/gltf-binary','.hdr':'application/octet-stream'};
export const server=createServer(async(req,res)=>{
 try{
  let path=decodeURIComponent(new URL(req.url,'http://local').pathname).replace(/^\/arcade\//,'').replace(/^\/+/, '');
  if(path.startsWith('games/pickle-panic/'))path=path.replace(/^games\//,'');
  let file=resolve(root,path);
  if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  if((await stat(file)).isDirectory())file=resolve(file,'index.html');
  if(relative(root,file).split(sep).some(part=>['source-assets','work','.git','node_modules','__pycache__'].includes(part))){res.writeHead(403).end();return;}
  const data=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-cache'}).end(data);
 }catch{res.writeHead(404).end('Not found');}
});
if(process.argv[1]===fileURLToPath(import.meta.url)){
 server.listen(Number(process.env.PORT||8127),'127.0.0.1',()=>console.log('Studio: http://127.0.0.1:8127/pickle-panic/studio/'));
}
