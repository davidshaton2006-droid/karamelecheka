import assert from 'node:assert/strict';
import {createResidentTraffic,syncResidentTraffic,stepResidentTraffic,residentTrafficSnapshot} from '../dist/resident-traffic.js';
import {createTown} from '../dist/town.js';
const p=(x,z)=>({x,z}),road=(id,...path)=>({id,path,length:path.slice(1).reduce((n,v,i)=>n+Math.hypot(v.x-path[i].x,v.z-path[i].z),0)});
const home=(id,x,z)=>({id,kind:'residence',x,z:z+5.45,door:p(x,z),level:1,resident:{id:'resident-'+id,name:id,pet:{id:'pet-'+id,name:'Питомец',species:'cat'}}});
const work=(id,x,z,kind='market')=>({id,kind,x,z:z+5.45,door:p(x,z),level:1,name:'Работа'});
function fixture(){return {radius:0,gridRadius:0,plots:[],zones:[],frontages:[home('h',0,0),work('w',20,0),work('clinic',30,0,'clinic')],roads:[
 road('first',p(0,0),p(10,0)),road('direct',p(10,0),p(20,0)),
 road('side-a',p(0,0),p(0,10)),road('side-b',p(0,10),p(20,10)),road('side-c',p(20,10),p(20,0)),road('clinic-road',p(20,0),p(30,0))
 ]}}
const snap=rt=>residentTrafficSnapshot(rt)[0];
function moveToFirst(rt){for(let i=0;i<250;i++){const s=stepResidentTraffic(rt,.1)[0];if(s.phase==='to-work'&&s.at.x>2&&s.at.x<8)return s}throw Error('resident did not enter first road')}
const base=fixture(),rt=createResidentTraffic(base);let before=moveToFirst(rt);
if(rt.graph.isPathValid){const unrelated=structuredClone(base);unrelated.roads.push(road('unrelated',p(100,100),p(110,100)));const same=syncResidentTraffic(rt,unrelated)[0];assert.equal(same.path,before.path,'unrelated road edit keeps actual path identity');assert.equal(same.progress,before.progress);before=same;}
const relocated=createResidentTraffic(base),relocateTown=structuredClone(base);relocateTown.frontages[0].door=p(2,0);relocateTown.frontages[0].x=2;const atOldHome=snap(relocated).at,relocatedCar=syncResidentTraffic(relocated,relocateTown)[0];assert.equal(relocatedCar.phase,'to-home');assert.deepEqual(relocatedCar.at,atOldHome);assert.equal(relocatedCar.path.at(-1).x,2);
const revised=structuredClone(base);revised.roads=revised.roads.filter(r=>r.id!=='direct');
let after=syncResidentTraffic(rt,revised)[0];
assert.equal(after.id,before.id);assert.equal(after.goalId,before.goalId);assert.deepEqual(after.at,before.at,'rerouting cannot reposition the car');
assert.ok(after.path.some(pt=>pt.z===10),'detour used after road removal');
assert.deepEqual(after.path[0],p(before.at.x,before.at.z));
const moved=stepResidentTraffic(rt,.1)[0];assert.ok(Math.hypot(moved.at.x-before.at.x,moved.at.z-before.at.z)<=.37);
const gone=structuredClone(revised);gone.roads=gone.roads.filter(r=>r.id!=='first');
const last=snap(rt);after=syncResidentTraffic(rt,gone)[0];
assert.equal(after.phase,'stranded');assert.deepEqual(after.at,last.at);assert.equal(after.intendedGoalId,'w');
assert.deepEqual(stepResidentTraffic(rt,10)[0].at,last.at,'removed road cannot teleport off-road car');
after=syncResidentTraffic(rt,base)[0];assert.equal(after.phase,'to-work');assert.equal(after.goalId,'w');assert.deepEqual(after.at,last.at);
const disconnected=structuredClone(base);disconnected.roads=disconnected.roads.filter(r=>['first','side-a'].includes(r.id));
const entry=snap(rt);
after=syncResidentTraffic(rt,disconnected)[0];assert.equal(after.phase,'to-home');assert.equal(after.goalId,'h');assert.equal(after.intendedGoalId,'w');assert.deepEqual(after.at,entry.at);
after=syncResidentTraffic(rt,base)[0];assert.equal(after.phase,'to-work');assert.equal(after.goalId,'w');assert.deepEqual(after.at,entry.at);
let phases=new Set();for(let i=0;i<1200;i++){const s=stepResidentTraffic(rt,.1)[0];phases.add(s.phase);assert.ok(Number.isFinite(s.at.x)&&Number.isFinite(s.at.z))}
for(const phase of ['working','to-home','home','to-errand','errand'])assert.ok(phases.has(phase),'missing '+phase);
const stable=JSON.stringify(base);syncResidentTraffic(rt,base);stepResidentTraffic(rt,10);assert.equal(JSON.stringify(base),stable,'runtime must not edit persistent town');
const rt2=createResidentTraffic(createTown());const ids=residentTrafficSnapshot(rt2).map(v=>v.id);stepResidentTraffic(rt2,20);const old=residentTrafficSnapshot(rt2);syncResidentTraffic(rt2,structuredClone(rt2.town));assert.deepEqual(residentTrafficSnapshot(rt2),old,'unchanged rebuild keeps full runtime position and goal');assert.deepEqual(ids,residentTrafficSnapshot(rt2).map(v=>v.id));
// Two trips have different destinations but a shared directed street.
const shared={radius:0,gridRadius:0,plots:[],zones:[],frontages:[home('a',0,0),home('b',4,0),home('c',8,0),home('d',12,0),home('e',16,0),work('x',40,0),work('y',50,0)],roads:[road('line',p(0,0),p(50,0))]};
const traffic=createResidentTraffic(shared);let observed=false;
for(let i=0;i<500;i++){const all=stepResidentTraffic(traffic,.1);for(let j=0;j<all.length;j++)for(let k=j+1;k<all.length;k++){const a=all[j],b=all[k];if(a.phase==='to-work'&&b.phase==='to-work'&&a.goalId!==b.goalId&&a.at.x>17&&b.at.x>17){observed=true;assert.ok(Math.abs(a.at.x-b.at.x)>=1.99,'shared-direction gap across different destinations')}}}assert.ok(observed);
console.log('Resident traffic: stable rerouting, detour/U-turn, stranded/recovery, parked work/errands/home, rebuild persistence, shared-road gap OK');
