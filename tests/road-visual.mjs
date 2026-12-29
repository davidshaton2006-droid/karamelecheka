import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {createTown,expandTown,buildResidence,construct} from '../dist/town.js';
import {baseStreets,network,project,custom} from '../dist/streets.js';
import {section} from '../dist/planning.js';
import {buildTownScene} from '../dist/town-world.js';

const build=state=>{const scene=buildTownScene(state);scene.group.updateMatrixWorld(true);return scene};
const mesh=(scene,layer)=>scene.group.children.find(o=>o.userData.roadLayer===layer);
const rays=(m,x,z)=>m?new T.Raycaster(new T.Vector3(x,12,z),new T.Vector3(0,-1,0),0,20).intersectObject(m,true):[];
const peak=(m,x,z)=>Math.max(-Infinity,...rays(m,x,z).map(h=>h.point.y));
const key=r=>[r.baseId,r.from,r.to,r.a.x,r.a.z,r.b.x,r.b.z].join('/');
const triangles=o=>(o.geometry.index?.count??o.geometry.attributes.position.count)/3;
function metrics(scene,state){
 const segments=scene.roadSegments;
 assert.deepEqual(segments.filter(r=>r.layer==='base').map(key),baseStreets(state.town).map(key));
 assert.deepEqual(segments.filter(r=>r.layer==='custom').map(r=>[r.a,r.b]),custom(state.town).map(r=>[r.a,r.b]));
 const prop=scene.group.getObjectByName('town-street-props');assert.ok(prop?.userData.urbanFurniture);
 assert.ok(!scene.walkable.includes(prop),'decorative furniture is not a new collision barrier');
 assert.equal(prop.userData.cityAction,undefined);
 const detail=prop.userData.streetDetails;
 assert.ok(detail.parking>0&&detail.parking<=24);
 assert.ok(detail.lamps>0&&detail.lamps<=32);
 assert.ok(detail.trees>0&&detail.trees<=18);
 assert.equal(detail.parking,detail.bays.length);
 assert.equal(detail.lamps+detail.trees,detail.furniture.length);
 for(const p of detail.furniture)for(const road of segments)
  assert.ok(project(p,road).d>=road.width/2+p.r+.044,'street furniture must stay clear of all active carriageways');
 for(const bay of detail.bays){
  for(const x of [-bay.width/2,bay.width/2])for(const z of [-bay.length/2,bay.length/2]){
   const corner={x:bay.x+x*Math.cos(bay.angle)+z*Math.sin(bay.angle),z:bay.z-x*Math.sin(bay.angle)+z*Math.cos(bay.angle)};
   for(const road of segments)assert.ok(project(corner,road).d>=road.width/2-.001,'marked curb bay must not be painted on a driving lane');
  }
 }
 let roadTris=triangles(prop),meshes=0;
 scene.group.traverse(o=>{if(o.isMesh&&o.userData.roadLayer){roadTris+=triangles(o);meshes++;}});
 assert.ok(meshes<=2,'merged road meshes remain batched');
 return {roadTris,detail};
}

const state={coins:100000,town:createTown()};
let scene=build(state),base=mesh(scene,'base'),stats=metrics(scene,state);
assert.ok(stats.roadTris<13000,'starter road + street furniture budget');
// A raised sidewalk is present outside the active asphalt, but does not
// continue across the actual intersection/turning surface.
assert.ok(peak(base,1.36,0)>.12);
assert.ok(peak(base,0,4)>.029&&peak(base,0,4)<.06);
const color=new T.Color('#e4e3d9'),g=base.geometry,p=g.attributes.position,c=g.attributes.color;
let crossingPaint=0,centrePaint=0;
for(let i=0;i<p.count;i++){
 if(Math.abs(c.getX(i)-color.r)>.00001||Math.abs(c.getY(i)-color.g)>.00001||Math.abs(c.getZ(i)-color.b)>.00001)continue;
 if(Math.abs(p.getX(i))<1.12&&Math.abs(p.getZ(i)-6.37)<.36)crossingPaint++;
 if(Math.abs(p.getX(i))<.5&&Math.abs(p.getZ(i)-4)<.5)centrePaint++;
}
assert.ok(crossingPaint>=12,'actual painted zebra geometry on the valid arm');
assert.equal(centrePaint,0,'no lane/crosswalk stripe through the turning centre');

// Remove an actual original section spanning two partial generated edges.
// Neither the asphalt nor the adjacent curb/sidewalk may bridge the gap.
const part=section(state.town,{x:0,z:0});assert.ok(part&&part.source==='base');
assert.ok(construct(state,{kind:'edit',part}).ok);
scene=build(state);base=mesh(scene,'base');
assert.equal(network(state.town).locate({x:0,z:0}),null);
assert.equal(rays(base,0,0).length,0);
assert.equal(rays(base,1.36,0).length,0,'no orphan sidewalk bridging demolished asphalt');
assert.ok(rays(base,0,5).length);
assert.ok(rays(base,0,4).length,'connected crossing is not removed');
assert.ok(construct(state,{kind:'avenue',points:[{x:0,z:-4},{x:0,z:4}],curved:false}).ok);
scene=build(state);
assert.ok(network(state.town).locate({x:0,z:0}));
assert.equal(rays(mesh(scene,'base'),0,0).length,0);
assert.ok(peak(mesh(scene,'custom'),0,0)>.18,'replacement is visible as actual custom road');

// A custom road uses flat true ends instead of old permanent round caps.
// Mitered bends keep every existing centreline segment visible.
const free={coins:100000,town:createTown()};
assert.ok(construct(free,{kind:'avenue',points:[{x:36,z:0},{x:60,z:0}],curved:false}).ok);
scene=build(free);let customMesh=mesh(scene,'custom');
assert.ok(rays(customMesh,59.8,0).length);
assert.equal(rays(customMesh,60.2,0).length,0,'nothing past the saved custom endpoint');
assert.equal(rays(customMesh,60.2,1.3).length,0,'no sidewalk cap extending past a cut');
assert.ok(construct(free,{kind:'avenue',points:[{x:60,z:0},{x:68,z:8},{x:73,z:16}],curved:true}).ok);
scene=build(free);customMesh=mesh(scene,'custom');
for(const r of custom(free.town)){
 const q={x:(r.a.x+r.b.x)/2,z:(r.a.z+r.b.z)/2};
 assert.ok(rays(customMesh,q.x,q.z).length,'every active custom curve center segment has asphalt');
}
assert.equal(rays(customMesh,73.3,16.48).length,0,'no endcap beyond the final oblique road');

// Road visuals remain a bounded detail layer even on built-out districts.
const full={coins:100000,town:createTown()};
while(full.town.radius<4)assert.ok(expandTown(full).ok);
for(const q of [...full.town.plots])if(q.kind==='vacant')assert.ok(buildResidence(full,q.id).ok);
const large=metrics(build(full),full);
assert.ok(large.roadTris<30000,'full radius4 road + street furniture budget');
console.log('Road visuals: exact active metadata, neutral surface, raised sidewalk, zebra geometry, real cuts/reconstruction, flat custom ends, clear parking/furniture and batched LOD OK.');
console.log('Road+props triangle census: starter '+stats.roadTris+', full radius4 '+large.roadTris+'.');
