import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../dist/sw.js',import.meta.url),'utf8');
const scope='https://test.example/game/';
const tag=(await readFile(new URL('../VERSION',import.meta.url),'utf8')).trim().replaceAll('.','');
const previous=source.match(/const PREVIOUS='karamel-v(\d+)'/)[1];
assert.notEqual(previous,tag);
const currentCache='karamel-v'+tag,previousCache='karamel-v'+previous;
const gameUrl=v=>'game.js?v='+v;
const cachesData=new Map(), listeners=new Map();let calls=0,offline=false,claimed=false,waiting=false,htmlVersion=tag;
const key=request=>typeof request==='string'?new URL(request,scope).href:request instanceof URL?request.href:request.url;
async function fetchResource(request){calls++;if(offline)throw Error('offline');const url=key(request);return new Response(url.endsWith('index.html')||url===scope?`<script src="game.js?v=${htmlVersion}"></script>`:'asset:'+url,{status:200})}
const cacheFor=name=>{if(!cachesData.has(name))cachesData.set(name,new Map());const data=cachesData.get(name);return {async match(req){const r=data.get(key(req));return r?.clone()},async put(req,res){await Promise.resolve();data.set(key(req),res.clone())},async addAll(reqs){for(const req of reqs)data.set(key(req),await fetchResource(req))}}};
const caches={open:async name=>cacheFor(name),keys:async()=>[...cachesData.keys()],delete:async name=>cachesData.delete(name)};
vm.runInNewContext(source,{URL,Request,Response,caches,fetch:fetchResource,self:{registration:{scope},addEventListener:(name,fn)=>listeners.set(name,fn),skipWaiting:async()=>{waiting=true},clients:{claim:async()=>{claimed=true}}}});
async function life(name){let promise;listeners.get(name)({waitUntil(p){promise=p}});await promise}
async function request(path,mode='same-origin',cache='default'){let response;listeners.get('fetch')({request:{url:new URL(path,scope).href,method:'GET',mode,cache},respondWith(p){response=p}});return response}
htmlVersion=previous;await assert.rejects(life('install'),/version mismatch/);assert.equal(cachesData.has(currentCache),false);assert.equal(waiting,false);
htmlVersion=tag;await life('install');assert.equal(waiting,true);
await cacheFor(previousCache).put(new URL(gameUrl(previous),scope),new Response('old game'));
await cacheFor('karamel-v029').put(new URL('world-data/district-0.pack?v=029',scope),new Response('original district piece'));await life('activate');assert.equal(claimed,true);assert.equal(cachesData.has('karamel-v029'),false);assert.equal(cachesData.has(previousCache),true);
let before=calls;const shell=await request('','navigate');assert.ok((await shell.text()).includes(gameUrl(tag)));assert.equal(calls,before);
const fresh=await request(gameUrl(tag));assert.equal(fresh.status,200);assert.equal(calls,before);
const old=await request(gameUrl(previous));assert.equal(await old.text(),'old game');assert.equal(calls,before);
for(const module of [...source.matchAll(/'([a-z][a-z-]*\.js)\?v=(\d+)'/g)].filter(m=>m[2]===tag)){
 const active=await request(module[1]+'?v='+tag);assert.equal(active.status,200);assert.equal(calls,before);
}
const absent=await request('world.js?v='+previous);assert.equal(absent.status,503);assert.equal(calls,before);
await cacheFor(previousCache).put(new URL('models/puppy.jpg?v=025',scope),new Response('unchanged texture'));
const migrated=await request('models/puppy.jpg?v=025');assert.equal(await migrated.text(),'unchanged texture');assert.equal(calls,before);
const repaired=await request('models/puppy.jpg?v=025','same-origin','reload');assert.match(await repaired.text(),/asset:/);assert.equal(calls,before+1);before=calls;
const district=await request('world-data/district-0.pack?v=029');assert.equal(await district.text(),'original district piece');assert.equal(calls,before);
const texture=await request('models/kitten.mesh?v=025');assert.equal(texture.status,200);assert.equal(calls,before+1);
offline=true;const warmed=await request('models/kitten.mesh?v=025');assert.equal(warmed.status,200);assert.equal(calls,before+1);
assert.equal((await request('models/puppy.mesh?v=025')).status,503);
console.log('SW: version shell, previous module isolation, awaited asset cache and offline warmed asset OK');
