import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as T from '../dist/vendor/three.module.js';
import {ensureTown,expandTown,buildResidence,MAX_TOWN_RADIUS} from '../dist/town.js';
import {buildTownScene,buildParkScene,townPlotPosition} from '../dist/town-world.js';
const state={coins:100000};ensureTown(state);
const required=['home','home2','park','shop','vet','hotel'];
const plotAction={player:'home',home2:'home2',park:'park',shop:'shop',vet:'vet',hotel:'hotel'};
const expectedCore=[
 ['home',[-6.020196533203125,3.5067834663391113,-2.678801039457321]],
 ['home2',[-2.345196533203125,3.5079576587677,2.4088076519966126]],
 ['shop',[-6.020196533203125,.9805469584465026,-7.0411923980712885]],
 ['vet',[-.612696533203125,1.8953077983856201,-3.2165144062042237]],
 ['hotel',[4.0598034667968745,2.0034570693969727,-3.9961920976638794]],
 ['park',[-5.232696533203125,.6214074718952178,7.921308002471924]],
];
const digest=a=>createHash('sha256').update(Buffer.from(a.buffer,a.byteOffset,a.byteLength)).digest('hex');
// Import exactly the same loader revision as the rendered town. Avoid a
// separate module instance (the version query is part of the ESM identity).
const worldSource=await fs.readFile(new URL('../dist/town-world.js',import.meta.url),'utf8');
const loader=worldSource.match(/from ['"]\.\/(private-city\.js(?:\?v=\d+)?)['"]/);
assert.ok(loader,'the town must import the original core loader');
const city=await import(new URL('../dist/'+loader[1],import.meta.url));
let requests=0;
globalThis.fetch=async(path)=>{requests++;return new Response(await fs.readFile(new URL('../dist/'+path.split('?')[0],import.meta.url)))};
const unloaded=buildTownScene(state);
assert.equal(unloaded.ready,false,'no procedural village substitute before original is loaded');
assert.equal(unloaded.landmarks.length,0);
assert.equal(unloaded.group.children.length,0);
const loading=city.loadBuiltInCity();
assert.equal(buildTownScene(state).ready,false,'incomplete asynchronous core must not be presented');
assert.equal(await loading,true);
assert.equal(requests,7,'all original fragments loaded');
const info=city.getPrivateInfo();

function census(scene){let meshes=0,triangles=0,vertices=0;
 scene.group.traverse(obj=>{if(!obj.isMesh)return;meshes++;const g=obj.geometry,pos=g.getAttribute('position'),normal=g.getAttribute('normal'),color=g.getAttribute('color');assert.ok(pos&&normal&&color,'all town meshes have positions, normals and colors');assert.equal(pos.count,normal.count);assert.equal(pos.count,color.count);assert.ok(pos.count>0);for(const buffer of [pos.array,normal.array,color.array])assert.ok(buffer.every(Number.isFinite),'finite mesh data');vertices+=pos.count;triangles+=(g.index?.count??pos.count)/3;});
 return {meshes,triangles,vertices};
}
function verifyTown(){
 const scene=buildTownScene(state),stats=census(scene);
 assert.equal(scene.ready,true);
 const occupied=state.town.plots.filter(p=>p.kind!=='vacant');assert.equal(scene.landmarks.length,occupied.length);
 assert.equal(new Set(scene.landmarks.map(l=>l.plotId)).size,occupied.length);
 assert.deepEqual(scene.coreLandmarks.map(l=>[l.action,l.position]),expectedCore);
 assert.deepEqual(scene.coreBounds.min.toArray(),[-9.5400390625,-.5322265625,-12.291015625]);
 assert.deepEqual(scene.coreBounds.max.toArray(),[9.5751953125,5.353515625,12.3837890625]);
 for(const a of required)assert.equal(scene.landmarks.filter(m=>m.action===a).length,1,'one original destination '+a);
 for(const p of occupied){
  const action=plotAction[p.kind]??'city:lot:'+p.id,marker=scene.landmarks.find(m=>m.plotId===p.id);
  assert.ok(marker,'missing saved plot '+p.id);assert.equal(marker.action,action);
  if(!plotAction[p.kind]){const {x,z}=townPlotPosition(p);assert.equal(marker.position[0],x);assert.equal(marker.position[2],z);}
 }
 scene.group.updateMatrixWorld(true);
 const cores=[];scene.group.traverse(o=>{if(o.isMesh&&o.userData.coreCity)cores.push(o)});
 assert.equal(cores.length,1,'exactly one original imported core');
 const core=cores[0],g=core.geometry;
 assert.equal(core.name,'original-owner-city-core');
 assert.equal(info.triangles,106563,'authenticated source triangle count unchanged');
 assert.equal(g.index.count,(info.renderTriangles??info.triangles)*3);
 assert.equal(g.attributes.position.count,142937);
 assert.equal(digest(g.attributes.position.array),'de96e13f1718be235a60881ac5792a85a53cab89dfdd4650d02f6cd3622f60b6');
 assert.equal(digest(g.attributes.color.array),'c00f75a942755ec85bac2e02ef7d81aec79b1ced3f9a5db8d14ec79854a63db9');
 assert.deepEqual(core.position.toArray(),[0,0,0]);assert.deepEqual(core.scale.toArray(),[1,1,1]);
 assert.deepEqual(core.quaternion.toArray(),[0,0,0,1]);
 const original=scene.coreBounds;
 const overlapsXZ=b=>b.max.x>original.min.x+1e-4&&b.min.x<original.max.x-1e-4&&b.max.z>original.min.z+1e-4&&b.min.z<original.max.z-1e-4;
 let satellites=0;
 scene.group.traverse(o=>{
  if(!o.isMesh||!o.name.startsWith('town-lot-'))return;
  satellites++;
  const b=new T.Box3().setFromObject(o);
  assert.equal(overlapsXZ(b),false,'extension parcel must not cover an original building: '+o.name);
 });
 assert.equal(satellites,occupied.length-required.length);
 const terrain=scene.group.getObjectByName('new-district-roads');assert.ok(terrain,'extension road mesh present');
 const p=terrain.geometry.attributes.position,ind=terrain.geometry.index;
 // The only allowed geometry spanning the core below its lowest point is the
 // foundation. Check every other terrain triangle stays outside its rectangle.
 for(let i=0;i<ind.count;i+=3){
  const a=ind.getX(i),b=ind.getX(i+1),c=ind.getX(i+2);
  const maxY=Math.max(p.getY(a),p.getY(b),p.getY(c));if(maxY<original.min.y-1e-4)continue;
  const minX=Math.min(p.getX(a),p.getX(b),p.getX(c)),maxX=Math.max(p.getX(a),p.getX(b),p.getX(c));
  const minZ=Math.min(p.getZ(a),p.getZ(b),p.getZ(c)),maxZ=Math.max(p.getZ(a),p.getZ(b),p.getZ(c));
  assert.ok(maxX<=original.min.x+1e-4||minX>=original.max.x-1e-4||maxZ<=original.min.z+1e-4||minZ>=original.max.z-1e-4,'extension terrain may not hide the imported surface');
 }
 assert.ok(scene.walkBounds.max.x>scene.walkBounds.min.x);assert.ok(Number.isFinite(scene.walkY));assert.ok(scene.distance>0&&scene.height>0);assert.ok(stats.meshes<=state.town.plots.length+4);
 scene.group.traverse(o=>{if(o.isMesh)o.geometry.dispose()});
 return stats;
}
const start=verifyTown();assert.ok(start.triangles<160000,'starter original+extension triangle regression');
while(state.town.radius<4)assert.ok(expandTown(state).ok);
for(const lot of [...state.town.plots])if(lot.kind==='vacant')assert.ok(buildResidence(state,lot.id).ok);
const full=verifyTown();assert.ok(full.triangles<250000,'outer LOD triangle regression');
assert.equal(requests,7,'rebuilding and expanding the city does not refetch the original core');
const park=buildParkScene(),parkStats=census(park);assert.ok(park.landmarks.some(x=>x.action==='object:ball'));assert.ok(park.walkBounds.max.x>park.walkBounds.min.x);assert.ok(parkStats.triangles<20000);
console.log(`Restored core + extension: 25 plots ${start.triangles} tris/${start.meshes} meshes; full ${state.town.plots.length} plots ${full.triangles} tris/${full.meshes} meshes; park ${parkStats.triangles} tris. Original fingerprints, six landmarks, asynchronous loading and nonoverlap OK.`);

import {streetNetwork,addStreetLife,designLayer} from '../dist/town-world.js';
import {createTown,develop,pave} from '../dist/town.js';
const roadState={town:createTown(),coins:2000};
const houses=roadState.town.plots.filter(p=>p.resident);
const gates=roadState.town.plots.filter(p=>['park','shop','vet','hotel'].includes(p.kind));
const network=streetNetwork(roadState.town);
for(const home of houses)for(const facility of gates){
 const journey=network(home,[facility]);assert.ok(journey);
 for(const pos of journey.path)assert.ok(Math.abs(pos.x)>=12||Math.abs(pos.z)>=18);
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
advance(1);const initial=streets.children.map(o=>o.position.clone());advance(2);
assert.ok(streets.children.some((o,i)=>o.position.distanceTo(initial[i])>1));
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
assert.ok(census(expanded).triangles>100000);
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
