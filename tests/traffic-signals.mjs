import assert from 'node:assert/strict';
import {createTown} from '../dist/town.js';
import {employment} from '../dist/planning.js';
import {createResidentTraffic,stepResidentTraffic,residentTrafficSignals,residentTrafficSnapshot,syncResidentTraffic} from '../dist/resident-traffic.js';
// Real starter road graph, not a toy renderer or a second simulator.
const town=createTown(),original=JSON.stringify(town),rt=createResidentTraffic(town),rt2=createResidentTraffic(structuredClone(town));
const jobs=employment(town).jobs,vetGoal=town.plots.find(p=>p.kind==='vet').id;
const vetWorkers=new Set([...jobs].filter(([,j])=>j.destination.id===vetGoal).map(([id])=>id));
assert.ok(vetWorkers.size>=2,'fixture must reproduce vet parking contention');
const phases=new Set(),reasons=new Set(),served=new Set(),visited=new Set(),signalPhases=new Set();
let sawVetQueue=false,actualVetArrivals=0,maxVetParked=0,crossings=0,observedRedWait=false;
for(let i=0;i<4000;i++){
 const cars=stepResidentTraffic(rt,.1),signals=residentTrafficSignals(rt);
 for(const s of signals){
  signalPhases.add(s.phase);
  // The logical body centre in the central conflict region may belong to
  // just one car. Approaches stop outside it at the red or reservation line.
  const occupants=cars.filter(c=>c.at&&Math.hypot(c.at.x-s.x,c.at.z-s.z)<1.2);
  assert.ok(occupants.length<=1,'overlapping centre conflict at '+s.id+' tick '+i);
  if(occupants.length){assert.equal(s.ownerId,occupants[0].id,'intersection occupancy must own reservation');crossings++}
 }
 const vetCars=cars.filter(c=>c.goalId===vetGoal),parked=vetCars.filter(c=>c.parked&&c.at);
 maxVetParked=Math.max(maxVetParked,parked.length);assert.ok(parked.length<=1,'shared vet terminal overlap');
 if(parked.length){actualVetArrivals++;if(parked[0].phase==='working')served.add(parked[0].homeId)}
 for(const c of cars){
  phases.add(c.phase);if(c.waitingReason)reasons.add(c.waitingReason);
  if(c.phase==='working'||c.phase==='errand')visited.add(c.id);
  if(c.waitingReason==='parking'&&c.goalId===vetGoal&&c.queued){sawVetQueue=true;assert.equal(c.parked,false);assert.equal(c.parkingState,'queue');if(parked[0])assert.ok(Math.hypot(c.at.x-parked[0].at.x,c.at.z-parked[0].at.z)>=2,'queue stopped before occupied entrance')}
  if(c.waitingReason==='signal'&&c.queued){observedRedWait=true;assert.ok(c.signalId);assert.ok(signals.some(s=>s.id===c.signalId));assert.ok(c.speed<.2)}
 }
 if(i===1000){const before=residentTrafficSnapshot(rt);syncResidentTraffic(rt,structuredClone(town));assert.deepEqual(residentTrafficSnapshot(rt).map(c=>({id:c.id,at:c.at,goal:c.goalId})),before.map(c=>({id:c.id,at:c.at,goal:c.goalId})),'rebuild must not teleport cars in signal/parking queues')}
 if(i<300){stepResidentTraffic(rt2,.1);assert.deepEqual(residentTrafficSignals(rt),residentTrafficSignals(rt2),'deterministic phase and ownership');assert.deepEqual(cars.map(c=>[c.id,c.at,c.waitingReason]),residentTrafficSnapshot(rt2).map(c=>[c.id,c.at,c.waitingReason]))}
}
assert.ok(sawVetQueue&&actualVetArrivals>0&&maxVetParked===1);
assert.ok([...vetWorkers].every(id=>served.has(id)),'all vet workers eventually enter, no starvation');
assert.equal(visited.size,rt.cars.size,'every resident reaches a destination');
assert.ok(observedRedWait&&crossings>0);for(const phase of ['ns','ew','all-red'])assert.ok(signalPhases.has(phase));
for(const reason of ['parking','signal','following'])assert.ok(reasons.has(reason));
assert.equal(JSON.stringify(town),original,'signals and queue runtime must not touch saves');
console.log('Traffic signals: actual starter city, exclusive junctions, red stops, vet overflow queues, all workers served, deterministic phases and rebuild continuity OK');
// A single common approach must serve its actual lane head before a follower
// can reserve the terminal, even when departure order differs.
const P=(x,z)=>({x,z});
const mkHome=(id,x)=>({id,kind:'residence',x,z:5.45,door:P(x,0),level:1,resident:{id:'r-'+id,name:id,pet:{id:'p-'+id,name:id,species:'cat'}}});
const line={radius:0,gridRadius:0,plots:[],zones:[],roads:[{path:[P(0,0),P(40,0)],length:40}],frontages:[mkHome('a',0),mkHome('b',4),mkHome('c',8),{id:'clinic',kind:'clinic',x:40,z:5.45,door:P(40,0),level:1}]};
const lineRt=createResidentTraffic(line),lineServed=new Set();
for(let i=0;i<2200;i++){const rows=stepResidentTraffic(lineRt,.1),parked=rows.filter(c=>c.phase==='working'&&c.goalId==='clinic');assert.ok(parked.length<=1);for(const c of parked)lineServed.add(c.id)}
assert.equal(lineServed.size,3,'common directed entrance must eventually serve all queued residents');
// Opposite-side houses can share a driveway. At creation and after the
// waiting resident becomes visible there must not be two parked bodies at it.
const paired=structuredClone(line);paired.frontages[1].door=P(0,0);paired.frontages[1].x=0;paired.frontages[1].z=-5.45;
const pairedRt=createResidentTraffic(paired),pairedSeen=new Set();
for(let i=0;i<1800;i++){
 const rows=stepResidentTraffic(pairedRt,.1),parked=rows.filter(c=>c.parked&&c.at);
 for(const c of rows)if(c.at)pairedSeen.add(c.id);
 for(let a=0;a<parked.length;a++)for(let b=a+1;b<parked.length;b++)assert.ok(Math.hypot(parked[a].at.x-parked[b].at.x,parked[a].at.z-parked[b].at.z)>1.5,'duplicate parked driveway bodies');
}
assert.equal(pairedSeen.size,3,'waiting resident eventually appears on a clear real road');
