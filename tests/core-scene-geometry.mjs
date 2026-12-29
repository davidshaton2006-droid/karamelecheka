import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {createTown} from '../dist/town.js';
import {baseStreets,position,siteAngle,siteDoor} from '../dist/streets.js';
import {buildTownScene} from '../dist/town-world.js';

// The live scene must no longer load the old protected/archived city package.
let fetches=0;const oldFetch=globalThis.fetch;globalThis.fetch=async()=>{fetches++;throw new Error('No archive fetch expected from editable scene')};
const town=createTown();
const expected={player:'home',home2:'home2',shop:'shop',vet:'vet',hotel:'hotel',park:'park'};
const meshFor=(s,p)=>s.group.children.find(m=>m.name==='town-lot-'+p.id);
const rayDown=(m,x,z)=>{m.updateMatrixWorld(true);const ray=new T.Raycaster(new T.Vector3(x,15,z),new T.Vector3(0,-1,0),0,20);return ray.intersectObject(m,true)};
function scene(){const s=buildTownScene({town});s.group.updateMatrixWorld(true);assert.equal(s.ready,true);assert.equal(s.coreLandmarks.length,6);assert.equal(s.group.children.filter(m=>m.userData.coreCity||m.name==='original-owner-city-core').length,0);return s}
let s=scene();
for(const p of town.plots.filter(p=>expected[p.kind])){
 const m=meshFor(s,p),q=position(p),lm=s.coreLandmarks.find(l=>l.plotId===p.id);
 assert.ok(m?.isMesh&&m.userData.coreSite);assert.equal(m.userData.cityAction,'city:lot:'+p.id);assert.equal(m.userData.plotId,p.id);assert.equal(lm.action,expected[p.kind]);assert.deepEqual([lm.position[0],lm.position[2]],[q.x,q.z]);assert.equal(m.position.x,q.x);assert.equal(m.position.z,q.z);assert.equal(m.rotation.y,siteAngle(p));
 assert.ok(m.geometry.boundingBox.max.y>1.6,`real 3D geometry for ${p.kind}`);
 if(p.kind!=='park')assert.ok(m.geometry.boundingBox.max.y>=4,'core buildings are multi-storey');
}
assert.equal(new Set(s.group.children.filter(m=>m.userData.coreSite).map(m=>m.userData.plotId)).size,6);
const base=()=>s.group.children.find(m=>m.name==='town-base-roads');
const cut=baseStreets(town).find(e=>e.core&&e.a.x===0&&e.b.x===0&&Math.min(e.a.z,e.b.z)===6&&Math.max(e.a.z,e.b.z)===12);
assert.ok(cut);assert.ok(rayDown(base(),0,9).length,'active core asphalt exists');
const key=r=>[r.baseId,r.from,r.to,r.a.x,r.a.z,r.b.x,r.b.z].join('/');assert.deepEqual(s.roadSegments.filter(r=>r.layer==='base').map(key),baseStreets(town).map(key));
town.baseRoadCuts=[{id:cut.baseId,from:0,to:1}];s=scene();assert.equal(s.roadSegments.some(r=>r.layer==='base'&&r.baseId===cut.baseId),false);assert.equal(rayDown(base(),0,9).length,0,'deleted asphalt really vanishes, not only routing metadata');assert.ok(rayDown(base(),0,3).length,'adjacent active road remains');
town.baseRoadCuts=[];s=scene();assert.ok(rayDown(base(),0,9).length,'undo restores actual asphalt');
const player=town.plots.find(p=>p.kind==='player'),previous=position(player);player.wx=-39;player.wz=21;player.door={x:-36,z:21};player.angle=Math.PI/2;s=scene();const m=meshFor(s,player),lm=s.coreLandmarks.find(l=>l.plotId===player.id);assert.equal(m.position.x,-39);assert.equal(m.position.z,21);assert.deepEqual([lm.position[0],lm.position[2]],[-39,21]);assert.equal(s.group.children.filter(m=>m.name==='town-lot-'+player.id).length,1);assert.equal(rayDown(m,previous.x,previous.z).length,0,'moved building leaves no phantom at old location');const door=siteDoor(player,town);assert.ok(Math.abs(Math.hypot(s.spawn[0]-door.x,s.spawn[2]-door.z)-1.42)<.01,'spawn follows new home entrance at sidewalk clearance');
const resident=town.plots.find(p=>p.resident);assert.ok(meshFor(s,resident));resident.removed=true;s=scene();assert.equal(meshFor(s,resident),undefined);resident.removed=false;s=scene();assert.ok(meshFor(s,resident));
assert.equal(fetches,0);globalThis.fetch=oldFetch;
console.log('Editable city scene: 6 standalone urban addresses, no monolith or archive fetch, exact active road geometry/cut/undo, moved house and spawn, demolition/restore OK.');
