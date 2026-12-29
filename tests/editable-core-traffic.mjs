import assert from 'node:assert/strict';
import {createTown,construct} from '../dist/town.js';
import {section} from '../dist/planning.js';
import {network} from '../dist/streets.js';
import {createResidentTraffic,stepResidentTraffic,syncResidentTraffic,residentTrafficSnapshot} from '../dist/resident-traffic.js';
const state={coins:5000,town:createTown()},t=state.town,rt=createResidentTraffic(t);
let car=null,part=null;
for(let i=0;i<500&&!car;i++)for(const row of stepResidentTraffic(rt,.1)){
 if(!row.moving||!row.at)continue;
 const hit=section(t,row.at);
 if(hit?.source==='base'&&hit.selected.length>1){car=row;part=hit;break}
}
assert.ok(car&&part,'active resident on editable initial road');
const before=residentTrafficSnapshot(rt).find(v=>v.id===car.id),oldRoads=t.roads,oldCuts=t.baseRoadCuts;
assert.ok(construct(state,{kind:'edit',part}).ok);
assert.ok(t.baseRoadCuts?.length>0,'base road demolition survives in saved data');
const after=syncResidentTraffic(rt,t).find(v=>v.id===car.id);
assert.deepEqual(after.at,before.at,'base street change cannot teleport a resident car');
if(!network(t).locate(before.at))assert.equal(after.phase,'stranded');
assert.equal(after.intendedGoalId,before.intendedGoalId);
if(oldRoads===undefined)delete t.roads;else t.roads=oldRoads;
if(oldCuts===undefined)delete t.baseRoadCuts;else t.baseRoadCuts=oldCuts;
const restored=syncResidentTraffic(rt,t).find(v=>v.id===car.id);
assert.deepEqual(restored.at,before.at,'restoring an original street cannot teleport a car');
assert.ok(restored.phase!=='stranded','connected route restored');
assert.ok(network(t).isPathValid(restored.path),'recovered path uses active graph');
console.log('Editable-core traffic: real original road demolition/restoration preserves resident coordinate and goal.');
