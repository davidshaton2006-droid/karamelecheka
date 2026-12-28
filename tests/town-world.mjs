import assert from 'node:assert/strict';
import {ensureTown,expandTown,buildResidence,MAX_TOWN_RADIUS} from '../dist/town.js';
import {buildTownScene,buildParkScene} from '../dist/town-world.js';
const state={coins:100000};ensureTown(state);
const required=['home','home2','park','shop','vet','hotel'];
function census(scene){let meshes=0,triangles=0,vertices=0;
 scene.group.traverse(obj=>{if(!obj.isMesh)return;meshes++;const g=obj.geometry,pos=g.getAttribute('position'),normal=g.getAttribute('normal'),color=g.getAttribute('color');assert.ok(pos&&normal&&color,'all town meshes have positions, normals and colors');assert.equal(pos.count,normal.count);assert.equal(pos.count,color.count);assert.ok(pos.count>0);for(const buffer of [pos.array,normal.array,color.array])assert.ok(buffer.every(Number.isFinite),'finite mesh data');vertices+=pos.count;triangles+=(g.index?.count??pos.count)/3;});
 return {meshes,triangles,vertices};
}
function verifyTown(){const scene=buildTownScene(state),stats=census(scene);assert.equal(scene.landmarks.length,state.town.plots.length);assert.equal(new Set(scene.landmarks.map(l=>l.plotId)).size,state.town.plots.length);
 for(const a of required)assert.ok(scene.landmarks.some(m=>m.action===a),'missing '+a);
 for(const lot of state.town.plots.filter(p=>['vacant','residence'].includes(p.kind)))assert.ok(scene.landmarks.some(m=>m.action==='city:lot:'+lot.id));
 assert.ok(scene.walkBounds.max.x>scene.walkBounds.min.x);assert.ok(scene.walkY>=0);assert.ok(scene.distance>0&&scene.height>0);assert.ok(stats.meshes<=state.town.plots.length+1);
 scene.group.traverse(o=>{if(o.isMesh)o.geometry.dispose()});return stats;
}
const start=verifyTown();assert.ok(start.triangles<110000,'starter town triangle regression');
while(state.town.radius<MAX_TOWN_RADIUS)assert.ok(expandTown(state).ok);
for(const lot of [...state.town.plots])if(lot.kind==='vacant')assert.ok(buildResidence(state,lot.id).ok);
const full=verifyTown();assert.ok(full.triangles<220000,'outer LOD triangle regression');
const park=buildParkScene(),parkStats=census(park);assert.ok(park.landmarks.some(x=>x.action==='object:ball'));assert.ok(park.walkBounds.max.x>park.walkBounds.min.x);assert.ok(parkStats.triangles<20000);
console.log(`New town geometry: 25 plots ${start.triangles} tris/${start.meshes} meshes; full ${state.town.plots.length} plots ${full.triangles} tris/${full.meshes} meshes; park ${parkStats.triangles} tris. All landmarks and buffers valid.`);
