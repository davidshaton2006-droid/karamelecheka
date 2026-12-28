const CACHE='karamel-v029';
const SHELL=['./','index.html','style.css?v=029','game.js?v=029','save-store.js?v=029','simulation.js?v=029','world.js?v=029','icons.js?v=029','pet-models.js?v=029','private-city.js?v=029','vendor/three.module.js','vendor/three.core.js','icon.svg','manifest.json?v=029'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE&&k.startsWith('karamel-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
 const navigation=e.request.mode==='navigate';
 if(navigation){
  e.respondWith(fetch(e.request).then(r=>{if(r.ok)caches.open(CACHE).then(c=>c.put('./',r.clone()));return r}).catch(()=>caches.match('./').then(r=>r||caches.match('index.html'))));
  return;
 }
 e.respondWith(caches.match(e.request).then(cached=>{
  if(cached){fetch(e.request).then(r=>{if(r.ok)caches.open(CACHE).then(c=>c.put(e.request,r))}).catch(()=>{});return cached}
  return fetch(e.request).then(r=>{if(r.ok)caches.open(CACHE).then(c=>c.put(e.request,r.clone()));return r}).catch(()=>new Response('Not available',{status:503}));
 }));
});
