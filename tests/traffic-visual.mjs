import assert from 'node:assert/strict';
import {prepareTrafficPath,trafficVisualPose,trafficTurnPose,findParkingPose,trafficParkedPose} from '../dist/traffic-visual.js';
const close=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const samePose=(a,b,e=1e-6)=>{assert.ok(a.visible&&b.visible);close(a.x,b.x,e);close(a.z,b.z,e);close(delta(a.angle,b.angle),0,e)};
const make=(...p)=>prepareTrafficPath(p.map(([x,z])=>({x,z})));
const straight=make([0,0],[0,10]);
assert.equal(straight.length,10);
const ahead=trafficVisualPose(straight,4),reverse=trafficVisualPose(straight,4,{back:true});
close(ahead.x,.55);close(ahead.z,4);close(ahead.angle,0);close(reverse.x,-.55);close(reverse.z,4);close(Math.abs(reverse.angle),Math.PI);
assert.ok(ahead.x-reverse.x>.8,'opposing .8m vehicles do not overlap on straight .55m lanes');
const east=make([0,0],[10,0]);let p=trafficVisualPose(east,2);close(p.x,2);close(p.z,-.55);close(p.angle,Math.PI/2);assert.ok(Math.sin(p.angle)>.99,'vehicle headlights at local +Z face the direction of travel');
for(const route of [make([0,0],[0,6],[6,6]),make([0,0],[0,6],[-6,6]),make([0,0],[0,4],[.18,4.6],[.52,5.15],[1,5.6],[3,5.6])]){
 for(const back of [false,true]){
  let last=trafficVisualPose(route,0,{back});for(let x=.008;x<route.length;x+=.008){const at=trafficVisualPose(route,x,{back});assert.ok([at.x,at.z,at.angle].every(Number.isFinite));assert.ok(Math.hypot(at.x-last.x,at.z-last.z)<.08,'no positional jump at corner');assert.ok(Math.abs(delta(at.angle,last.angle))<.24,'heading must change smoothly near the corner');last=at}
 }
}
// A near-reversal is not an exact dead-end: its exit must still align with
// the distinct outgoing segment (no snap to the opposite old lane).
for(let deg=155;deg<180;deg+=4){const t=deg*Math.PI/180,r=make([0,0],[0,1.4],[1.4*Math.sin(t),1.4+1.4*Math.cos(t)]);let old=trafficVisualPose(r,0);for(let d=.002;d<r.length;d+=.002){const p=trafficVisualPose(r,d);assert.ok(Math.hypot(p.x-old.x,p.z-old.z)<.05,'acute turn position stays continuous');old=p}}
// An explicitly sampled dead-end turnaround joins both traffic lanes exactly.
const arrived=trafficVisualPose(straight,10,{terminalTurn:true}),departed=trafficVisualPose(straight,10,{back:true,terminalTurn:true});
samePose(arrived,trafficTurnPose(straight,{end:'destination',progress:0}));samePose(departed,trafficTurnPose(straight,{end:'destination',progress:1}));
for(let u=0;u<=1;u+=.02){let p=trafficTurnPose(straight,{end:'destination',progress:u});assert.ok(p.z<=10.000001&&p.z>=9.4);assert.ok(Math.abs(p.x)<=.55+1e-6)}
const noBay=trafficParkedPose(straight,{end:'destination'});assert.equal(noBay.visible,true);samePose(noBay,trafficVisualPose(straight,10));
const blocked=[{minX:1.2,maxX:3.0,minZ:0,maxZ:10}];assert.equal(findParkingPose(straight,{blocked}),null,'never invent a bay inside a building');
const slot=findParkingPose(straight);assert.ok(slot);assert.ok(slot.x-.4>1.125,'whole car stays outside the carriageway');assert.ok(slot.z<10&&slot.z>0);close(slot.angle,0);assert.equal(slot.visible,true);
const goalCross=[{a:{x:-6,z:10},b:{x:6,z:10},halfWidth:1.125}];const bay=findParkingPose(straight,{segments:goalCross});assert.ok(bay&&bay.setback>2,'do not park across an intersecting road');
const second=findParkingPose(straight,{occupied:[slot],slot:0});assert.ok(second&&Math.abs(second.z-slot.z)>1.56,'different cars do not occupy the same bay');
const wider=findParkingPose(straight,{roadHalfWidth:1.5});assert.ok(wider.x-.4>1.5);
// Compact city gate: graph cuts the physical straight road into 1m edges,
// and the perpendicular junction is only 3m from the clinic entrance.
const gate=make([-12,4],[-6,4],[0,4],[0,1]),gateRoads=[{a:{x:0,z:-6},b:{x:0,z:6},halfWidth:1.125},{a:{x:-12,z:4},b:{x:12,z:4},halfWidth:1.125},{a:{x:-12,z:-4},b:{x:12,z:-4},halfWidth:1.125}];
const clinicBay=findParkingPose(gate,{segments:gateRoads});assert.ok(clinicBay&&clinicBay.setback<1,'near-gate footprint safely clears a tight junction');assert.ok(clinicBay.x+.4< -1.125);assert.ok(clinicBay.z+.78<4-1.125);samePose(trafficVisualPose(gate,gate.length,{destinationParking:clinicBay,terminalTurn:true}),clinicBay);
const clinicBay2=findParkingPose(gate,{segments:gateRoads,occupied:[clinicBay]});assert.ok(clinicBay2&&Math.abs(clinicBay.z-clinicBay2.z)>1.56,'second clinic car receives distinct verified curb bay');assert.equal(findParkingPose(gate,{segments:gateRoads,occupied:[clinicBay,clinicBay2]}),null,'full curb lane has no fictitious third bay');
const noContinuation=findParkingPose(gate,{segments:gateRoads.filter(r=>r.a.x!==0||r.b.x!==0),occupied:[clinicBay]});assert.equal(noContinuation,null,'never park beyond gate without verified road continuation');
const split=make([0,-4],[0,-1],[0,0],[0,1]);assert.equal(split.forward.segments.at(-1).len,1);const splitBay=findParkingPose(split,{segments:gateRoads});assert.ok(splitBay,'collinear gate node splits do not invalidate a real curb bay');samePose(trafficVisualPose(split,split.length,{destinationParking:splitBay}),splitBay);
// A slot is shared across directed-leg changes. The parked car neither
// jumps to the lane nor instantly spins 180 degrees when leaving it.
const outbound=trafficVisualPose(straight,10,{destinationParking:slot,terminalTurn:true});samePose(outbound,slot);samePose(trafficParkedPose(straight,{parking:slot}),slot);
const returning=make([0,10],[0,0]);samePose(trafficVisualPose(returning,0,{homeParking:slot,terminalTurn:true}),slot);
let prev=slot;for(let d=.01;d<=4;d+=.01){const a=trafficVisualPose(returning,d,{homeParking:slot,terminalTurn:true});assert.ok(Math.hypot(a.x-prev.x,a.z-prev.z)<.16,'no jump while pulling out or turning at the shared endpoint');assert.ok(Math.abs(delta(a.angle,prev.angle))<.27,'never snap heading while pulling out');prev=a}
assert.ok(prev.x<0,'return travel uses opposite right-hand lane');
assert.equal(prepareTrafficPath([{x:0,z:0},{x:0,z:0}]),null);
assert.equal(prepareTrafficPath([{x:0,z:0},{x:Infinity,z:0}]),null);
assert.equal(trafficVisualPose(null,1),null);
assert.equal(trafficVisualPose(straight,NaN),null);
console.log('Traffic visual geometry: lane separation, smooth corner heading, endpoint turnaround, visible fallback, safe curb parking and directed-leg continuity OK.');
