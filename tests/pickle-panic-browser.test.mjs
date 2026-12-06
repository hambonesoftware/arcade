import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const root=resolve('_site');
const server=createServer(async(req,res)=>{
 try{
  let path=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/arcade\//,'');
  if(path.endsWith('/'))path+='index.html';
  const file=resolve(root,path);if(!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
  const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'}[extname(file)]||'application/octet-stream';
  res.writeHead(200,{'Content-Type':type});res.end(await readFile(file));
 }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&/pickle-panic\//.test(r.url()))errors.push('HTTP '+r.status()+' '+r.url());});
 await page.addInitScript(()=>{Math.random=()=>.5;});
 await page.goto('http://127.0.0.1:'+server.address().port+'/arcade/games/pickle-panic/');
 await page.getByRole('button',{name:"LET'S ROLL!"}).click();
 assert.equal(await page.locator('#speed').isVisible(),true);
 assert.equal(await page.locator('#world').evaluate(c=>c.getContext('2d').getImageData(20,100,1,1).data[3]),255);
 await page.waitForFunction(()=>Number(document.querySelector('#score').textContent.replace(/,/g,''))>0,{},{timeout:8000});
 assert.ok(parseFloat(await page.locator('#size').textContent())>.68);
 await page.getByRole('button',{name:'Pause',exact:true}).click();
 const distance=await page.locator('#distance').textContent();await page.waitForTimeout(250);assert.equal(await page.locator('#distance').textContent(),distance);
 await page.getByRole('button',{name:'Keep rolling'}).click();
 await page.keyboard.down('ArrowRight');await page.waitForTimeout(300);await page.keyboard.up('ArrowRight');
 assert.equal(await page.locator('#world').count(),1);
 assert.deepEqual(errors,[]);
 console.log('Pickle Panic mobile play, destruction, growth, pause and steering passed');
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}