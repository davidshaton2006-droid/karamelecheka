import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as T from '../dist/vendor/three.module.js';
import {ensureTown,expandTown,buildResidence,MAX_TOWN_RADIUS} from '../dist/town.js';
import {sites,position,network as graphNetwork} from '../dist/streets.js';
import {buildTownScene,buildParkScene,townPlotPosition} from '../dist/town-world.js';
const state={coins:100000};ensureTown(state);
const required=['home','home2','park','shop','vet','hotel'];
const plotAction={player:'home',home2:'home2',park:'park',shop:'shop',vet:'vet',hotel:'hotel'};
const digest=a=>createHash('sha256').update(Buffer.from(a.buffer,a.byteOffset,a.byteLength)).digest('hex');
// The original resource fingerprints and archive loader are still verified in
// tests/city.mjs. The owner now expressly requires an entirely editable core.
let requests=0;globalThis.fetch=async()=>{requests++;throw Error('Active town must not fetch monolithic archive')};
function census(scene){let meshes=0,triangles=0,vertices=0;
 scene.group.traverse(obj=>{if(!obj.isMesh)return;meshes++;const g=obj.geometry,pos=g.getAttribute('position'),normal=g.getAttribute('normal'),color=g.getAttribute('color');assert.ok(pos&&normal&&color,'all town meshes have positions, normals and colors');assert.equal(pos.count,normal.count);assert.equal(pos.count,color.count);assert.ok(pos.count>0);for(const buffer of [pos.array,normal.array,color.array])assert.ok(buffer.every(Number.isFinite),'finite mesh data');vertices+=pos.count;triangles+=(g.index?.count??pos.count)/3;});
 return {meshes,triangles,vertices};
}
function verifyTown(){
 const scene=buildTownScene(state),stats=census(scene);assert.equal(scene.ready,true);
 const occupied=sites(state.town).filter(p=>p.kind!=='vacant'&&p.kind!=='avenue');
 assert.equal(new Set(scene.landmarks.map(l=>l.plotId)).size,scene.landmarks.length);
 for(const a of required)assert.equal(scene.coreLandmarks.filter(m=>m.action===a).length,1,'one editable original destination '+a);
 scene.group.updateMatrixWorld(true);
 const cores=[];scene.group.traverse(o=>{if(o.isMesh&&(o.userData.coreCity||o.name==='original-owner-city-core'))cores.push(o)});
 assert.equal(cores.length,0,'archived static mesh must not render in active city');
 for(const p of occupied){
  const marker=scene.landmarks.find(l=>l.plotId===p.id);assert.ok(marker,'missing saved address '+p.id);
  const meshes=[];scene.group.traverse(o=>{if(o.isMesh&&o.userData.cityAction==='city:lot:'+p.id)meshes.push(o)});
  assert.ok(meshes.length,'address has its own directly selectable mesh '+p.id);
  const worldPos=position(p);assert.ok(Math.abs(marker.position[0]-worldPos.x)<.001);assert.ok(Math.abs(marker.position[2]-worldPos.z)<.001);
  if(plotAction[p.kind])assert.equal(marker.action,plotAction[p.kind]);
  if(['player','home2','residence'].includes(p.kind)){
   const b=new T.Box3();for(const mesh of meshes)b.union(new T.Box3().setFromObject(mesh));assert.ok(b.max.y-b.min.y>2.7,'preserve multi-storey architectural scale: '+p.id);
  }
 }
 assert.ok(scene.walkBounds.max.x>scene.walkBounds.min.x);assert.ok(Number.isFinite(scene.walkY));assert.ok(scene.distance>0&&scene.height>0);
 scene.group.traverse(o=>{if(o.isMesh)o.geometry.dispose()});return stats;
}
const start=verifyTown();assert.ok(start.triangles<200000,'starter mesh budget');
while(state.town.radius<4)assert.ok(expandTown(state).ok);
for(const lot of [...state.town.plots])if(lot.kind==='vacant')assert.ok(buildResidence(state,lot.id).ok);
const full=verifyTown();assert.ok(full.triangles<350000,'expanded mesh budget');assert.equal(requests,0,'no archive model loading');
const park=buildParkScene(),parkStats=census(park);assert.ok(park.landmarks.some(x=>x.action==='object:ball'));assert.ok(parkStats.triangles<20000);
console.log(`Editable multi-storey core: 25 plots ${start.triangles} tris/${start.meshes} meshes; full ${state.town.plots.length} plots ${full.triangles} tris/${full.meshes} meshes; park ${parkStats.triangles} tris. Six editable landmarks, no static import, finite geometry OK.`);

import {streetNetwork,addStreetLife,designLayer} from '../dist/town-world.js';
import {createTown,develop,pave} from '../dist/town.js';
const roadState={town:createTown(),coins:2000};
const houses=roadState.town.plots.filter(p=>p.resident);
const gates=roadState.town.plots.filter(p=>['park','shop','vet','hotel'].includes(p.kind));
const network=streetNetwork(roadState.town);
for(const home of houses)for(const facility of gates){
 const journey=network(home,[facility]);assert.ok(journey);
 assert.ok(graphNetwork(roadState.town).isPathValid(journey.path),'route follows the actual active streets');
}
assert.ok(develop(roadState,'plot:1:1','market').ok);
const target=roadState.town.plots.find(p=>p.kind==='market');
const origin=roadState.town.plots.find(p=>p.x===-1&&p.z===-2);
const before=streetNetwork(roadState.town)(origin,[target]);
assert.ok(pave(roadState,'plot:-1:-1','plot:-1:-1').ok);
const after=streetNetwork(roadState.town)(origin,[target]);
assert.ok(after.path.length<=before.path.length);
const surface=designLayer({kind:'avenue',points:[{x:10,z:42},{x:19,z:48}]}).children[0];
assert.ok(surface.isMesh&&surface.geometry.attributes.position.count>0);
const streets=new T.Group(),advance=addStreetLife(streets,roadState.town);
advance(1);const initial=new Map(streets.children.map(o=>[o.uuid,o.position.clone()]));
for(let i=1;i<=30;i++)advance(1+i*.1);
assert.ok(streets.children.some(o=>initial.has(o.uuid)&&o.position.distanceTo(initial.get(o.uuid))>.25),'visible street life advances over realistic walking time');
assert.ok(expandTown(roadState).ok);
const shortcut=streetPlanTest();
function streetPlanTest(){
 const endpoints=roadState.town.plots.filter(p=>p.x===3&&Math.abs(p.z)===3);
 const distance=()=>streetNetwork(roadState.town)(endpoints[0],[endpoints[1]]).path.length-1;
 const old=distance();
 assert.ok(pave(roadState,'plot:3:-2','plot:3:2').ok);
 return [old,distance()];
}
assert.deepEqual(shortcut,[12,10]);

import {construct,design,startTrip,dispatchOptions} from '../dist/town.js';
const freshCity={town:createTown(),coins:5000};
const draw={kind:'avenue',points:[{x:36,z:0},{x:59,z:0},{x:59,z:-13}],curved:true};
const ghost=designLayer({...draw,plan:design(freshCity.town,draw)});
assert(ghost.children.length);
assert(construct(freshCity,draw).ok);
const clinicTool={kind:'clinic',point:{x:46,z:7}};
assert(designLayer({...clinicTool,plan:design(freshCity.town,clinicTool)}).children.length===2);
assert(construct(freshCity,clinicTool).ok);
assert(construct(freshCity,{kind:'residence',point:{x:46,z:-7}}).ok);
const expanded=buildTownScene(freshCity);
assert(expanded.group.getObjectByProperty('name','town-lot-site-1')||expanded.group.children.some(m=>m.userData.cityAction==='city:lot:site-1'));
const run=addStreetLife(expanded.group,freshCity.town);
startTrip(freshCity.town,dispatchOptions(freshCity.town)[0].homeId,Date.now());
run(3);run(4);
assert.ok(census(expanded).triangles>10000);
console.log('Free district, ghost road, buildings, courier and city traffic geometry OK');
import {landStream} from '../dist/town-world.js';
const land=new T.Group(),stream=landStream(land,freshCity.town);
stream({x:0,z:0});
assert.equal(land.children.length,25);
const firstTile=land.children[0],fingerprint=digest(firstTile.geometry.attributes.position.array);
let disposed=false;firstTile.geometry.addEventListener('dispose',()=>disposed=true);
stream({x:14000,z:-19000});
assert(disposed);assert.equal(land.children.length,25);
stream({x:0,z:0});
assert.equal(digest(land.children[0].geometry.attributes.position.array),fingerprint);
console.log('Meadow tile count, eviction and stable return OK');
