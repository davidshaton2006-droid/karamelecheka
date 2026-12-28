import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';

const parts=await Promise.all(Array.from({length:7},(_,i)=>fs.readFile(new URL('../dist/world-data/district-'+i+'.pack',import.meta.url))));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
// Fingerprints of the exact authorized game resources at the initial core
// release, not reconstructed mesh files. No pack may be replaced or omitted.
assert.deepEqual(parts.map(digest),[
  '6a6fb89dccf5510cb41e5682aee640211d39e737ebfee17a47cbe83b04091b43',
  '9235a02aa0c3170f90bb107260b7e88a12bf57cf3d0899cf89595229a0a9873d',
  '6d68a49f84d4a5062e40178bec80d8f3dd96e432ffe20d98cc6d57e2212e53e2',
  'cc19092540d5d7c37e50ee1571884c87239b3ab618ee6cb49e7ae9be7aaae4f1',
  'db27f1234a315895e47f4b34a73ab1816b814013b5b1335766c8f4c962d80d1b',
  '2ad1e0d5a5e0046e1f52755b549e4182b56818541af8ca4b5a7e3ab357c522c0',
  '0b4a23ecbd6ce369aaf06087f6a72b189042dfea1ace3bcd7877b813e2ed0c6f',
]);
assert.equal(parts.reduce((sum,p)=>sum+p.length,0),1281626);
let requests=[],mode='ok';
globalThis.fetch=async(path,options={})=>{
  const match=String(path).match(/^\.\/world-data\/district-([0-6])\.pack\?v=029$/);
  assert.ok(match,'stable original pack URL required: '+path);
  const index=Number(match[1]),cache=options.cache??'default';requests.push({index,cache});
  if(mode==='missing'&&index===4)return new Response('missing',{status:503});
  if(mode==='corrupt-first'&&cache!=='reload'&&index===2){const bytes=Buffer.from(parts[index]);bytes[123]^=255;return new Response(bytes);}
  return new Response(parts[index]);
};

const city=await import('../dist/private-city.js');
assert.equal(city.hasPrivateCity(),false);
assert.equal(city.makePrivateCity(),null);
const coldStart=performance.now();
const a=city.loadBuiltInCity(),b=city.loadBuiltInCity();
assert.equal(city.hasPrivateCity(),false,'partial loading is not exposed as ready');
assert.equal(city.makePrivateCity(),null);
assert.deepEqual(await Promise.all([a,b]),[true,true]);
const cold=performance.now()-coldStart;
assert.equal(requests.length,7,'concurrent loading shares one complete fetch');
assert.deepEqual(requests.map(r=>r.index).sort((a,b)=>a-b),[0,1,2,3,4,5,6]);
assert.ok(requests.every(r=>r.cache==='default'));
const warmStart=performance.now();assert.equal(await city.loadBuiltInCity(),true);
const warm=performance.now()-warmStart;
assert.equal(requests.length,7,'loaded core is reused without another request');

const info=city.getPrivateInfo();
assert.equal(info.vertices,142937);
assert.equal(info.triangles,106563,'authenticated source triangle count');
assert.equal(info.renderTriangles,95257);
assert.equal(info.droppedDegenerateTriangles,1015);
assert.equal(info.droppedDuplicateTriangles,10291);
assert.equal(info.ambiguousCoincidentTriangles,156,'different-color coincident variants are kept');
assert.equal(info.bytes,2994937);
assert.equal(info.repairedNormals,13913,'only originally missing normals need repair');
assert.equal(info.degenerateOnlyNormals,109,'only-degenerate vertices receive a harmless fallback');
const first=city.makePrivateCity(),scene=city.makePrivateCity();
assert.equal(scene.mesh.geometry.index.count,info.renderTriangles*3);
assert.equal(scene.mesh.geometry.attributes.position.count,142937);
assert.deepEqual(scene.bounds.min.toArray(),[-9.5400390625,-.5322265625,-12.291015625]);
assert.deepEqual(scene.bounds.max.toArray(),[9.5751953125,5.353515625,12.3837890625]);
assert.deepEqual(scene.landmarks.map(l=>[l.action,l.position]),[
  ['home',[-6.020196533203125,3.5067834663391113,-2.678801039457321]],
  ['home2',[-2.345196533203125,3.5079576587677,2.4088076519966126]],
  ['shop',[-6.020196533203125,.9805469584465026,-7.0411923980712885]],
  ['vet',[-.612696533203125,1.8953077983856201,-3.2165144062042237]],
  ['hotel',[4.0598034667968745,2.0034570693969727,-3.9961920976638794]],
  ['park',[-5.232696533203125,.6214074718952178,7.921308002471924]],
]);
const g=scene.mesh.geometry;
function typedDigest(array){return digest(Buffer.from(array.buffer,array.byteOffset,array.byteLength));}
// Original coordinates and colors are byte-exact. Only the derived render
// index drops zero-area and exact same-color coincident triangles.
assert.equal(typedDigest(g.attributes.position.array),'de96e13f1718be235a60881ac5792a85a53cab89dfdd4650d02f6cd3622f60b6');
assert.equal(typedDigest(g.attributes.color.array),'c00f75a942755ec85bac2e02ef7d81aec79b1ced3f9a5db8d14ec79854a63db9');
assert.equal(typedDigest(g.index.array),'2fd139d8c33d54cb5e2853270bce1690e1f6839bd830191ff36589f64252cf94');
const normals=g.attributes.normal.array;
for(let i=0;i<normals.length;i+=3){const length=Math.hypot(normals[i],normals[i+1],normals[i+2]);assert.ok(Math.abs(length-1)<1e-5,'missing/invalid normal at vertex '+i/3);}
assert.ok(g.boundingBox&&g.boundingSphere,'prepared geometry has valid bounds');
assert.notEqual(first.mesh.geometry,scene.mesh.geometry,'scene wrappers are independently disposable');
assert.equal(first.mesh.geometry.attributes.position.array,g.attributes.position.array,'immutable original arrays prepared once');
assert.equal(first.mesh.geometry.attributes.normal.array,g.attributes.normal.array);
assert.equal(first.mesh.material,scene.mesh.material,'one shared material instead of a leak on each entry');
first.landmarks[0].position[0]=1000;
first.bounds.min.x=1000;
first.meta.name='mutated';
first.mesh.geometry.dispose();
assert.equal(scene.landmarks[0].position[0],-6.020196533203125,'landmark edits in another instance do not leak');
assert.equal(city.makePrivateCity().landmarks[0].position[0],-6.020196533203125);
assert.equal(city.makePrivateCity().bounds.min.x,-9.5400390625);
assert.equal(city.getPrivateInfo().name,'Мой личный город');
const prepStart=performance.now();
for(let i=0;i<100;i++){const view=city.makePrivateCity();assert.equal(view.mesh.geometry.index.count,285771);view.mesh.geometry.dispose();}
const prep=performance.now()-prepStart;

// A correctly sized but modified cached fragment fails AES-GCM; one clean
// reload of all stable fragments recovers. No retry loop on persistent failure.
requests=[];mode='corrupt-first';
const repair=await import('../dist/private-city.js?repair-test');
assert.equal(await repair.loadBuiltInCity(),true);
assert.equal(requests.length,14);
assert.ok(requests.slice(0,7).every(r=>r.cache==='default'));
assert.ok(requests.slice(7).every(r=>r.cache==='reload'));
assert.equal(typedDigest(repair.makePrivateCity().mesh.geometry.index.array),typedDigest(g.index.array));

requests=[];mode='missing';
const retry=await import('../dist/private-city.js?missing-test');
assert.equal(await retry.loadBuiltInCity(),false);
assert.equal(requests.length,14,'persistent network error makes at most two complete attempts');
assert.equal(retry.hasPrivateCity(),false);
assert.equal(retry.makePrivateCity(),null,'never expose an incomplete core or pretend it is loaded');
mode='ok';
assert.equal(await retry.loadBuiltInCity(),true,'later explicit retry works after connectivity recovers');
assert.equal(requests.length,21);
assert.equal(retry.makePrivateCity().mesh.geometry.index.count,285771);
// Run the actual render-index preparation against a tiny synthetic fixture:
 // reversed duplicate, a different color variant, and a degenerate triangle.
const source=await fs.readFile(new URL('../dist/private-city.js',import.meta.url),'utf8');
const prepFn=source.slice(source.indexOf('function prepareRenderIndices('),source.indexOf('function decodeCity('));
const prepare=new Function(prepFn+';return prepareRenderIndices')();
const p=new Float32Array([0,0,0, 1,0,0, 0,1,0, 0,0,0, 1,0,0, 0,1,0]);
const n=new Float32Array(Array.from({length:6},()=>[0,0,1]).flat());
const colors=new Uint32Array([1,1,1, 2,2,2]);
const original=new Uint32Array([0,1,2, 2,1,0, 3,4,5, 0,0,1]);
const cleaned=prepare(p,n,colors,original);
assert.deepEqual([...original],[0,1,2,2,1,0,3,4,5,0,0,1],'raw index unchanged');
assert.deepEqual([...cleaned.renderIndices],[0,1,2,3,4,5],'one triangle per known color, no zero-area face');
assert.equal(cleaned.droppedDuplicateTriangles,1);
assert.equal(cleaned.droppedDegenerateTriangles,1);
assert.equal(cleaned.ambiguousCoincidentTriangles,1);
console.log('Original city: exact seven packs, 106563 source / 95257 rendered triangles, six landmarks, repaired normals, cached lifecycle, corruption/retry OK.');
console.log('Original city local-memory benchmark: cold decode '+cold.toFixed(1)+'ms, warm ready '+warm.toFixed(3)+'ms, 100 geometry wrappers '+prep.toFixed(1)+'ms (not HTTP/GPU FPS).');
