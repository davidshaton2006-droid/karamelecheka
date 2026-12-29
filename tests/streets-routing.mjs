import assert from 'node:assert/strict';
import {network,distance,sampleRoute} from '../dist/streets.js';
import {createTown,construct} from '../dist/town.js';
import {section} from '../dist/planning.js';

const p=(x,z)=>({x,z});
const road=(...path)=>({path,length:path.slice(1).reduce((sum,q,i)=>sum+distance(path[i],q),0)});
const site=(id,x,z,kind='residence')=>({id,kind,x,z,door:p(x,z)});
const home=site('home',0,0),goal=site('goal',20,0,'market');
const detached=site('detached',40,0,'market');
const town={radius:0,gridRadius:0,plots:[],frontages:[home,goal,detached],roads:[
  road(p(0,0),p(10,0),p(20,0)),
  road(p(40,0),p(45,0)),
]};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
const assertRoute=(graph,trip,start,dest,length)=>{
  assert.ok(trip,'expected a connected route');
  assert.deepEqual(trip.path[0],start,'the new route starts at the actual road coordinate');
  assert.equal(trip.destination,dest);
  close(trip.length,length);
  close(trip.path.slice(1).reduce((sum,q,i)=>sum+distance(trip.path[i],q),0),trip.length);
  assert.ok(graph.isPathValid(trip.path),'every segment of the returned route is covered by current roads');
};

let graph=network(town);
const old=graph.route(home,[goal]);
assertRoute(graph,old,p(0,0),goal,20);
const start=p(5,0),out=graph.routeFrom(start,[detached,goal]);
assertRoute(graph,out,start,goal,15);
assertRoute(graph,graph.routeFrom(start,[home]),start,home,5);
assert.deepEqual(graph.locate(start),{point:start,distance:0});
assert.equal(graph.locate(p(5,.41)),null,'rendered lane offset is not silently snapped');
assert.equal(graph.routeFrom(p(5,.41),[goal]),null);
const snapped=graph.locate(p(5,.41),{snapTolerance:.5});
assert.deepEqual(snapped.point,start);close(snapped.distance,.41);
assertRoute(graph,graph.routeFrom(p(5,.41),[goal],{snapTolerance:.5}),start,goal,15);
assert.equal(graph.routeFrom(p(5,8),[goal],{snapTolerance:20}),null,'explicit snapping is bounded');
assert.equal(graph.routeFrom(start,[detached]),null,'disconnected destination does not teleport');
assertRoute(graph,graph.routeFrom(goal.door,[goal]),goal.door,goal,0);
assert.deepEqual(graph.routeFrom(goal.door,[goal]).path,[goal.door]);

assert.equal(graph.isSegmentValid(p(2,0),p(18,0)),true,'coverage spans intermediate graph nodes');
assert.equal(graph.isSegmentValid(p(18,0),p(2,0)),true,'current roads are bidirectional');
assert.equal(graph.isSegmentValid(p(0,0),p(45,0)),false,'collinear but disconnected road is not a valid segment');
assert.equal(graph.isSegmentValid(p(5,0),p(5,0)),true);
assert.equal(graph.isSegmentValid(p(25,0),p(25,0)),false);
assert.equal(graph.isPathValid([p(5,0)]),true);
assert.equal(graph.isPathValid([p(25,0)]),false);
for(const value of [null,[],[p(Infinity,0)],[p(NaN,0)],'street'])assert.equal(graph.isPathValid(value),false);
assert.equal(graph.routeFrom(p(NaN,0),[goal]),null);
assert.equal(graph.routeFrom(start,null),null);
assert.equal(graph.routeFrom(start,[null]),null);

// Inserting an intersection subdivides a saved segment, but its physical
// coverage is unchanged. An in-flight route must remain valid.
const crossing={...town,roads:[...town.roads,road(p(7,-5),p(7,5))]};
const withJunction=network(crossing);
assert.ok(withJunction.junctions.some(q=>Math.abs(q.x-7)<1e-7&&Math.abs(q.z)<1e-7));
assert.ok(withJunction.isPathValid(old.path));
assert.ok(withJunction.isSegmentValid(p(2,0),p(18,0)));
assertRoute(withJunction,withJunction.routeFrom(p(7,0),[goal]),p(7,0),goal,13);

// A street edit deletes the last section but leaves a new detour connected
// behind the vehicle. Starting at the current coordinate, routeFrom may turn
// around and follow the remaining graph rather than restarting at home.
const edited={...town,roads:[
  road(p(0,0),p(10,0),p(15,0)),
  road(p(10,0),p(10,10),p(20,10),p(20,0)),
  town.roads[1],
]};
const changed=network(edited),mid=p(12,0);
assert.equal(changed.isPathValid([mid,p(20,0)]),false,'old remainder crosses a demolished road');
assert.equal(changed.isPathValid(old.path),false);
assert.ok(changed.isPathValid([p(0,0),p(10,0),p(15,0)]));
const reroute=changed.routeFrom(mid,[goal]);
assertRoute(changed,reroute,mid,goal,32);
assert.deepEqual(reroute.path.slice(0,2),[mid,p(10,0)],'turn back on the surviving segment');
assert.ok(reroute.path.some(q=>q.z===10),'uses new detour');
assert.equal(changed.locate(p(17,0)),null,'vehicle on removed segment is not moved to distant road');
assert.equal(changed.routeFrom(p(17,0),[goal]),null);

const severed=network({...edited,roads:[edited.roads[0],edited.roads[2]]});
assert.ok(severed.locate(mid),'vehicle is still on surviving road');
assert.equal(severed.routeFrom(mid,[goal]),null,'no route through missing detour');
assertRoute(severed,severed.routeFrom(mid,[home]),mid,home,12);

// A geometric shortcut across a bend is not a road, even when both ends
// lie on it. Interior starts on diagonal/curved-polyline sections are valid.
const turnGoal=site('turn-goal',10,0,'market');
const bend=network({radius:0,gridRadius:0,plots:[],frontages:[home,turnGoal],roads:[road(p(0,0),p(5,5),p(10,0))]});
assert.equal(bend.isSegmentValid(p(0,0),p(10,0)),false);
assert.equal(bend.isSegmentValid(p(0,0),p(5,5)),true);
assertRoute(bend,bend.routeFrom(p(2.5,2.5),[turnGoal]),p(2.5,2.5),turnGoal,Math.sqrt(12.5)+Math.sqrt(50));

// Exercise the actual game's road construction/edit entry point: persisted
// paid roads, frontage placement, section selection and deletion. This is
// the same graph consumed by resident/dispatch planning in the game scene.
const state={coins:3000,town:createTown()};
const buildRoad=(...points)=>({kind:'avenue',points:points.map(([x,z])=>p(x,z)),curved:false});
assert.ok(construct(state,buildRoad([36,0],[84,0])).ok);
assert.ok(construct(state,buildRoad([72,-22],[72,22])).ok);
assert.ok(construct(state,{kind:'residence',point:p(56.2,5)}).ok);
assert.ok(construct(state,{kind:'clinic',point:p(77,-14.75)}).ok);
const [nativeHome,nativeClinic]=state.town.frontages;
const before=network(state.town),nativeTrip=before.route(nativeHome,[nativeClinic]);
assert.ok(nativeTrip&&before.isPathValid(nativeTrip.path));
const at=sampleRoute(nativeTrip.path,nativeTrip.length*.35),current=p(at.x,at.z);
const remaining=before.routeFrom(current,[nativeClinic]);
assert.ok(remaining&&before.isPathValid(remaining.path));
close(remaining.path[0].x,current.x);close(remaining.path[0].z,current.z);
const cut=section(state.town,p(62,0));
assert.ok(cut);
assert.ok(construct(state,{kind:'edit',part:cut}).ok);
const after=network(state.town);
assert.equal(after.isPathValid(nativeTrip.path),false,'the actual editor invalidates the old trip');
assert.equal(after.routeFrom(current,[nativeClinic]),null,'deleted road cannot be treated as an implicit connection');
console.log('Street routing: exact mid-edge starts, both directions, graph split/merge coverage, detours, deletion safety and real editor integration OK.');
