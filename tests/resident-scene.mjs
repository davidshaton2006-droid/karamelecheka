import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {createTown,construct} from '../dist/town.js';
import {addStreetLife} from '../dist/town-world.js';

// Rendered objects, not a second copy of the isolated route simulator.
const state={town:createTown(),coins:100000};
const visualState=new Map();let group=new T.Group();
let frame=addStreetLife(group,state.town,null,visualState),t=0;
frame(t);
const car=id=>group.children.find(c=>c.name==='resident-car-'+id);
const previous=new Map(),phases=new Map();let foundMoving=false;
function checkScene(dt){
 for(const row of frame.snapshot()){
  if(!row.at)continue;
  const mesh=car(row.id);assert.ok(mesh?.visible,`resident car ${row.id} remained visible`);
  assert.equal(mesh.userData.residentId,row.id);
  assert.equal(mesh.userData.travelPhase,row.phase);
  assert.equal(mesh.userData.trafficGoal,row.goalId);
  assert.ok(mesh.position.toArray().every(Number.isFinite));
  const xyz=mesh.position.clone();const old=previous.get(row.id);
  if(old)assert.ok(xyz.distanceTo(old)<=Math.max(.03,dt*15),`car ${row.id} jumped ${xyz.distanceTo(old)}m`);
  previous.set(row.id,xyz);
  if(!phases.has(row.id))phases.set(row.id,new Set());phases.get(row.id).add(row.phase);
  if(row.moving)foundMoving=true;
 }
}
checkScene(0);
for(let i=0;i<200;i++){t+=.1;frame(t);checkScene(.1)}
assert.ok(foundMoving,'there is an actual moving resident car');
// Add a real extension while cars are in flight, then reconstruct the scene as
// World.buildScene does. The same runtime IDs and rendered poses survive.
const runtime=frame.runtime;
const beforeIds=new Set(frame.snapshot().filter(r=>r.at).map(r=>r.id));
assert.ok(construct(state,{kind:'avenue',points:[{x:36,z:0},{x:59,z:0},{x:59,z:-13}],curved:true}).ok);
group.traverse(o=>{if(o.isMesh)o.geometry.dispose()});
group=new T.Group();frame=addStreetLife(group,state.town,runtime,visualState);
assert.equal(frame.runtime,runtime);
assert.deepEqual(new Set(frame.snapshot().filter(r=>r.at).map(r=>r.id)),beforeIds);
frame(t);checkScene(0);
for(let i=0;i<1800;i++){t+=.1;frame(t);checkScene(.1)}
assert.ok([...phases.values()].some(p=>p.has('home')&&p.has('to-home')&&(p.has('working')||p.has('errand'))),'rendered resident completes a round trip');
assert.ok(group.children.filter(c=>c.name.startsWith('resident-car-')).length<=20);
console.log('Resident scene: visible meshes, actual goal/phase, continuous poses, road construction during trip, retained runtime and round trip OK.');
