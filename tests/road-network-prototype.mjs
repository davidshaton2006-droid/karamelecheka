import assert from 'node:assert/strict';
import {ROAD_TYPES,normalizeRoad,laneGeometry,roadMetrics} from '../prototype/road-network.js';

const legacy={path:[{x:0,z:0},{x:20,z:0}],length:20};
const migrated=normalizeRoad(legacy);
assert.equal(migrated.type,'street','legacy roads default to local streets');
assert.equal(migrated.lanes,2);
assert.equal(migrated.oneWay,false);

const avenue=normalizeRoad({type:'avenue',path:[{x:0,z:0},{x:30,z:0},{x:30,z:30}]});
assert.equal(avenue.lanes,4);
assert.ok(Math.abs(avenue.length-60)<1e-9);
const lanes=laneGeometry(avenue);
assert.equal(lanes.length,4);
assert.equal(lanes.filter(l=>l.direction==='forward').length,2);
assert.equal(lanes.filter(l=>l.direction==='reverse').length,2);
assert.ok(lanes.every(l=>l.path.length===3&&l.path.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z))));
assert.ok(lanes[0].path[0].x>0,'reverse lanes should reverse their travel path');

const oneWay=normalizeRoad({type:'oneway',path:[{x:0,z:0},{x:0,z:25}]});
assert.equal(laneGeometry(oneWay).length,1);
assert.equal(laneGeometry(oneWay)[0].direction,'forward');
assert.equal(roadMetrics(oneWay).capacityPerHour,800);

assert.equal(normalizeRoad({type:'highway',lanes:3,path:legacy.path}),null,'two-way roads require balanced lane counts');
assert.equal(normalizeRoad({type:'unknown',path:legacy.path}),null);
assert.equal(normalizeRoad({type:'street',path:[{x:0,z:0},{x:0,z:0}]}),null);
assert.equal(normalizeRoad({type:'street',lanes:9,path:legacy.path}),null);
assert.equal(normalizeRoad({type:'street',laneWidth:9,path:legacy.path}),null);

const metrics=roadMetrics(avenue);
assert.equal(metrics.capacityPerHour,3400);
assert.equal(metrics.constructionCost,480);
assert.ok(metrics.maintenancePerHour>0);
assert.equal(ROAD_TYPES.highway.lanes,6);
console.log('Road prototype: legacy migration, road profiles, bidirectional/one-way lane geometry, curve offsets, validation and economy metrics OK.');
