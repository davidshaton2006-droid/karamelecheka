import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {createTown} from '../dist/town.js';
import {baseStreets,custom,nearest} from '../dist/streets.js';
import {buildTownScene,addStreetLife} from '../dist/town-world.js';
import {trafficFootprintsOverlap,prepareTrafficPath,findParkingPose,isParkingPoseValid} from '../dist/traffic-visual.js';

const town=createTown(),scene=buildTownScene({town}),visuals=new Map(),frame=addStreetLife(scene.group,town,null,visuals,scene.blocked);
const roads=baseStreets(town).map(r=>({...r,halfWidth:Number.isFinite(r.width)?r.width/2:1.125})).concat(custom(town).map(r=>({...r,halfWidth:1.125})));
const vetServed=new Set(),phases=new Set(),observedWaits=new Set();
let parkingQueueTicks=0,signalWaitTicks=0,walkerTicks=0;
const rangeColor=(mesh,range,expected)=>{const a=mesh.geometry.attributes.color,c=new T.Color(expected);for(let i=range[0];i<range[0]+range[1];i++){assert.ok(Math.abs(a.getX(i)-c.r)<1e-5);assert.ok(Math.abs(a.getY(i)-c.g)<1e-5);assert.ok(Math.abs(a.getZ(i)-c.b)<1e-5)}};
for(let k=0;k<=4000;k++){
 frame(k*.1,{x:0,z:0});
 const rows=frame.snapshot(),cars=scene.group.children.filter(o=>o.name.startsWith('resident-car-')&&o.visible);
 const signals=new Map(frame.signals().map(q=>[q.id,q]));
 for(const q of signals.values())phases.add(q.phase);
 const heads=scene.group.children.filter(o=>o.name.startsWith('traffic-signal-'));
 assert.ok(heads.length>0);
 assert.ok(heads.filter(o=>o.visible).length<=48,'bounded nearby signal head workload');
 for(const head of heads){
  const u=head.userData,q=signals.get(u.signalId);assert.ok(q,'no decorative signal without simulated junction');
  assert.equal(u.phase,q.phase);
  const green=q.phase===u.axis;assert.equal(u.green,green);
  assert.equal(u.lampColor,green?'#31d17a':'#ed4b42');
  if(k%10===0){rangeColor(head,u.redRange,green?'#452d2e':'#ed4b42');rangeColor(head,u.greenRange,green?'#31d17a':'#27483c')}
 }
 for(const r of rows){
  if(!r.at)continue;
  const mesh=cars.find(m=>m.userData.residentId===r.id);assert.ok(mesh,'visible simulated resident has rendered body');
  assert.equal(mesh.userData.waitingReason,r.waitingReason||null);
  if(r.waitingReason)observedWaits.add(r.waitingReason);
  if(r.waitingReason==='parking'){if(r.queued)parkingQueueTicks++;assert.equal(mesh.userData.parkingState,'queue');assert.equal(r.parked,false);assert.ok(mesh.userData.braking);}
  if(r.waitingReason==='signal'){signalWaitTicks++;assert.ok(mesh.userData.braking);}
  if(r.goalId==='plot:0:1'&&r.parked&&r.phase==='working')vetServed.add(r.id);
  if(mesh.userData.braking&&k%10===0)rangeColor(mesh,mesh.userData.brakeRange,'#ff4d42');
  if(mesh.userData.parkingState==='bay'){
   const p=visuals.get(r.id)?.parking;assert.ok(p,'bay label requires verified parking pose');
   assert.ok(isParkingPoseValid(p,{segments:roads,blocked:scene.blocked}),'no invented curb slot');
  }
 }
 for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++){
  const a=cars[i],b=cars[j],p={x:a.position.x,z:a.position.z,angle:a.rotation.y},q={x:b.position.x,z:b.position.z,angle:b.rotation.y};
  assert.ok(!trafficFootprintsOverlap(p,q,{carWidth:.82,carLength:1.59,clearance:0}),`rendered car footprints overlap at ${k*.1}s: ${a.name},${b.name}`);
 }
 const walkers=scene.group.children.filter(o=>o.name.startsWith('resident-walker-')&&o.visible);
 for(const walker of walkers){walkerTicks++;const p=walker.position,hit=nearest(p,roads);assert.ok(hit&&hit.d>=hit.halfWidth+.19,'walker outside carriageway');assert.ok(!scene.blocked.some(r=>p.x>r.minX&&p.x<r.maxX&&p.z>r.minZ&&p.z<r.maxZ),'walker outside building footprint');}
}
assert.ok(parkingQueueTicks>0&&signalWaitTicks>0,'actual signal waits and overflow queue rendered');
assert.ok(vetServed.size>=3,'three different residents eventually use vet without overlap');
assert.deepEqual(new Set(phases),new Set(['ns','ew','all-red']));
assert.ok(walkerTicks>0,'purposeful sidewalk residents visible');
const ready=prepareTrafficPath([{x:0,z:0},{x:0,z:12}]),road=[{a:{x:0,z:0},b:{x:0,z:12},halfWidth:1.125}];
const bay=findParkingPose(ready,{segments:road});assert.ok(bay&&isParkingPoseValid(bay,{segments:road}));
assert.equal(isParkingPoseValid(bay,{segments:road,blocked:[{minX:bay.x-.5,maxX:bay.x+.5,minZ:bay.z-.9,maxZ:bay.z+.9}]}),false,'old bay invalid when construction replaces it');
assert.equal(isParkingPoseValid(bay,{segments:[{a:{x:50,z:0},b:{x:50,z:12}}]}),false,'old bay invalid when road removed');
console.log('Realistic rendered traffic: actual phases and lamps, no overlapping vehicle body footprints, '+vetServed.size+' vet residents served sequentially, '+parkingQueueTicks+' parking wait samples, '+signalWaitTicks+' red wait samples, '+walkerTicks+' safe sidewalk samples.');
