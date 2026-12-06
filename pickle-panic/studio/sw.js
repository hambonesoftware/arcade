const PREFIX='pickle-studio-';
let downloading;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
 if(event.data?.type!=='DOWNLOAD')return;
 const port=event.ports[0];
 event.waitUntil((async()=>{
  if(downloading){port.postMessage({error:'Another lab download is in progress.'});return;}
  downloading=true;
  let name;
  try{
   const response=await fetch('offline-files.json',{cache:'no-store'});if(!response.ok)throw Error('Offline file catalog unavailable');
   const manifest=await response.json();name=PREFIX+manifest.version;
   const prior=await caches.keys();
   // A completed version already exists. Keep it and report success.
   if(prior.includes(name)&&await (await caches.open(name)).match(new URL('__complete__',self.registration.scope))){port.postMessage({done:true});return;}
   await caches.delete(name);const cache=await caches.open(name);let completed=0;
   for(const item of manifest.files){
    const url=new URL(item,self.registration.scope);const r=await fetch(url,{cache:'reload'});
    if(!r.ok)throw Error('HTTP '+r.status+' for '+item);
    await cache.put(url,r);port.postMessage({completed:++completed,total:manifest.files.length});
   }
   await cache.put(new URL('__complete__',self.registration.scope),new Response(manifest.version));
   for(const old of prior)if(old.startsWith(PREFIX)&&old!==name)await caches.delete(old);
   port.postMessage({done:true});
  }catch(error){if(name)await caches.delete(name);port.postMessage({error:error.message});}
  finally{downloading=false;}
 })());
});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET'||!event.request.url.startsWith(self.registration.scope))return;
 event.respondWith((async()=>{
  try{return await fetch(event.request);}
  catch(error){
   const names=(await caches.keys()).filter(x=>x.startsWith(PREFIX));
   for(const name of names){
    const cache=await caches.open(name);
    if(!await cache.match(new URL('__complete__',self.registration.scope)))continue;
    const url=new URL(event.request.url);url.search='';if(url.pathname.endsWith('/'))url.pathname+='index.html';
    const match=await cache.match(url);if(match)return match;
   }
   throw error;
  }
 })());
});
