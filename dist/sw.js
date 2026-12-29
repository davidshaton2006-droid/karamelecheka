const CACHE='karamel-v080';
const PREVIOUS='karamel-v070';
const REVISION='080';
const SHELL=['./','index.html','style.css?v=080','gameplay.css?v=080','game.js?v=080','manifest.json?v=080','care.js?v=080','icons.js?v=080','pet-animation.js?v=080','pet-models.js?v=080','planning.js?v=080','private-city.js?v=080','resident-traffic.js?v=080','save-store.js?v=080','simulation.js?v=080','streets.js?v=080','touch-controls.js?v=080','town-world.js?v=080','town.js?v=080','traffic-visual.js?v=080','urban-visual.js?v=080','world.js?v=080','vendor/three.module.js','vendor/three.core.js','icon.svg'];
const scope=new URL(self.registration.scope);
const appFiles=new Set(SHELL.filter(s=>s.includes('?v=')).map(s=>s.split('?')[0]));
// Original district was intentionally unchanged across releases; copy only its pinned resources.
const pinnedDistrict=Array.from({length:7},(_,i)=>'world-data/district-'+i+'.pack?v=029');
const pinnedModels=['models/kitten.mesh?v=025','models/kitten.jpg?v=025','models/puppy.mesh?v=025','models/puppy.jpg?v=025'];
const stableAssets=new Set([...pinnedDistrict,...pinnedModels]);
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
 const current=await caches.open(CACHE),names=await caches.keys();
 // Preserve any already downloaded immutable district pieces before evicting old shell caches.
 for(const name of names.filter(k=>k.startsWith('karamel-')&&k!==CACHE)){
  const older=await caches.open(name);
  for(const path of stableAssets){const url=new URL(path,scope);if(await current.match(url))continue;const cached=await older.match(url);if(cached)try{await current.put(url,cached.clone())}catch{}}
 }
 for(const name of names)if(name.startsWith('karamel-')&&name!==CACHE&&name!==PREVIOUS)await caches.delete(name);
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
  const stable=stableAssets.has(relative+url.search),repair=stable&&request.cache==='reload';
  if(hit&&!repair)return hit;
  // Immutable pet models and original district pieces retain their pinned revision.
  // A deliberate reload retries a failed immutable asset instead of reusing a corrupt cached copy.
  if(stable&&!repair&&(await caches.keys()).includes(PREVIOUS)){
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
  }catch{return (repair&&hit)||new Response('Not available',{status:503})}
 })());
});
