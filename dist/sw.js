const CACHE='karamel-v030';
const PREVIOUS='karamel-v029';
const REVISION='030';
const SHELL=['./','index.html','style.css?v=030','gameplay.css?v=030','game.js?v=030','world.js?v=030','town.js?v=030','town-world.js?v=030','care.js?v=030','touch-controls.js?v=030','save-store.js?v=030','simulation.js?v=030','icons.js?v=030','pet-models.js?v=030','pet-animation.js?v=030','vendor/three.module.js','vendor/three.core.js','icon.svg','manifest.json?v=030'];
const scope=new URL(self.registration.scope);
const appFiles=new Set(SHELL.filter(s=>s.includes('?v=')).map(s=>s.split('?')[0]));
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 try{
  await cache.addAll(SHELL.map(url=>new Request(new URL(url,scope),{cache:'reload'})));
  const html=await cache.match(new URL('index.html',scope));
  if(!html||!(await html.text()).includes('game.js?v='+REVISION))throw Error('Release shell version mismatch');
 }catch(error){await caches.delete(CACHE);throw error;}
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith('karamel-')&&name!==CACHE&&name!==PREVIOUS)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 const relative=url.pathname.slice(scope.pathname.length);
 if(request.mode==='navigate'&&(relative===''||relative==='index.html')){
  // Serve a complete, matching shell. The registration checks for updates separately.
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   return (await cache.match(new URL('index.html',scope)))||fetch(request);
  })());return;
 }
 event.respondWith((async()=>{
  const current=await caches.open(CACHE),hit=await current.match(request);
  if(hit)return hit;
  // Pet mesh/texture content is explicitly pinned to its own unchanged v025 revision.
  if(relative.startsWith('models/')&&url.searchParams.get('v')==='025'&&(await caches.keys()).includes(PREVIOUS)){
   const cached=await (await caches.open(PREVIOUS)).match(request);
   if(cached){try{await current.put(request,cached.clone())}catch{}return cached}
  }
  if(appFiles.has(relative)&&url.searchParams.get('v')!==REVISION){
   // An older open page may still need a lazily loaded module. Don't feed it a newer executable.
   const prior=(await caches.keys()).includes(PREVIOUS)?await caches.open(PREVIOUS):null;
   return (prior&&await prior.match(request))||new Response('Обновите страницу для новой версии игры',{status:503});
  }
  try{
   const response=await fetch(request);
   // Keep the worker alive until the cache write completes; quota failure still returns the response.
   if(response.ok)try{await current.put(request,response.clone())}catch{}
   return response;
  }catch{return new Response('Not available',{status:503})}
 })());
});
