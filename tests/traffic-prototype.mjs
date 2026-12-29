import assert from 'node:assert/strict';
import {createTrafficSimulation,addTrafficVehicle,setTrafficSignal,
  trafficSignalState,stepTraffic,removeTrafficVehicle} from '../prototype/traffic.js';

const signal={x:20,z:0,greenSeconds:10,redSeconds:10,offset:0,firstGreen:'ns'};
assert.equal(trafficSignalState(signal,0,'ns'),'green');
assert.equal(trafficSignalState(signal,0,'ew'),'red');
assert.equal(trafficSignalState(signal,10,'ew'),'green');
assert.equal(trafficSignalState(signal,20,'ns'),'green');

const sim=createTrafficSimulation({acceleration:3,braking:8,safeGap:3,headway:1,maxStep:.05});
assert.equal(setTrafficSignal(sim,'crossing',signal),true);
assert.equal(addTrafficVehicle(sim,{id:'eastbound',lane:'east',path:[{x:0,z:0},{x:40,z:0}],speedLimit:10,initialProgress:7}),true);
assert.equal(addTrafficVehicle(sim,{id:'following',lane:'east',path:[{x:0,z:0},{x:40,z:0}],speedLimit:10}),true);
assert.equal(addTrafficVehicle(sim,{id:'northbound',lane:'north',path:[{x:20,z:-20},{x:20,z:20}],speedLimit:8}),true);
// Opposite-direction traffic may share a street label but must not be a leader.
assert.equal(addTrafficVehicle(sim,{id:'westbound',lane:'east',path:[{x:40,z:0},{x:0,z:0}],speedLimit:7}),true);
assert.equal(addTrafficVehicle(sim,{id:'bad',path:[{x:0,z:0},{x:0,z:0}]}),false);
assert.equal(addTrafficVehicle(sim,{id:'out-of-range',path:[{x:0,z:0},{x:1,z:0}],initialProgress:2}),false);
assert.equal(addTrafficVehicle(sim,{id:'eastbound',path:[{x:0,z:0},{x:1,z:0}]}),false);

let state=stepTraffic(sim,4);
const lead=state.vehicles.find(v=>v.id==='eastbound');
const follow=state.vehicles.find(v=>v.id==='following');
assert.ok(lead.progress>7,'leader should advance from its seeded position');
assert.ok(follow.progress<lead.progress,'following vehicle must not pass its leader');
assert.ok(state.stats.vehicles===4,'snapshot should report all vehicles');
assert.ok(state.stats.lanes.some(l=>l.lane==='east'&&l.vehicles===3),'lane stats should group active traffic');
assert.ok(state.vehicles.find(v=>v.id==='westbound').progress>0,'opposite direction must be simulated independently');
assert.ok(lead.progress-follow.progress>=3,'same-lane cars must keep a non-zero gap');
assert.equal(state.signals[0].ew,'red');

// East-west traffic has red at the junction and must brake before crossing.
for(let i=0;i<40;i++)state=stepTraffic(sim,.1);
const stopped=state.vehicles.find(v=>v.id==='eastbound');
assert.ok(stopped.progress<20,'red light must prevent crossing the stop line');
assert.ok(stopped.speed<.5,'vehicle should be queued at a red signal');
assert.ok(state.stats.stopped>=1,'stopped queue should be reflected in traffic stats');

// When the green phase switches, the queue should start moving.
state=stepTraffic(sim,8);
assert.ok(state.time>=10);
assert.equal(state.signals[0].ew,'green');
state=stepTraffic(sim,2);
assert.ok(state.vehicles.find(v=>v.id==='eastbound').progress>stopped.progress);
assert.ok(state.vehicles.find(v=>v.id==='northbound').progress>0);
assert.equal(removeTrafficVehicle(sim,'following'),true);
assert.equal(removeTrafficVehicle(sim,'following'),false);
console.log('Traffic prototype: deterministic signal phases, red-light braking, lane-separated queues, following distance and vehicle lifecycle OK.');
