import assert from 'node:assert/strict';
import {createTown} from '../dist/town.js';
import {
 CORE_SITE_LAYOUT,sites,position,siteDoor,siteAngle,isCorePlot,isCompactSite,
 rawBaseStreets,baseStreets,normalizeBaseRoadCuts,network,roadProposal,frontage,distance,
} from '../dist/streets.js';
import {section,revision} from '../dist/planning.js';
const p=(x,z)=>({x,z}),close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
const road=(...path)=>({path,length:path.slice(1).reduce((sum,q,i)=>sum+distance(path[i],q),0)});
const initial=createTown(),original=structuredClone(initial);
const six=sites(initial).filter(isCorePlot);
assert.equal(six.length,6);
assert.deepEqual(six.map(q=>q.id).sort(),Object.values(CORE_SITE_LAYOUT).map(q=>q.plotId).sort());
assert.equal(new Set(six.map(q=>JSON.stringify(siteDoor(q,initial)))).size,6,'distinct original addresses, not a shared gate');
for(const q of six){
 const spec=CORE_SITE_LAYOUT[q.kind];
 assert.deepEqual(position(q),p(spec.x,spec.z));assert.deepEqual(siteDoor(q,initial),spec.door);
 assert.equal(siteAngle(q),spec.angle);
 assert.equal(q,initial.plots.find(x=>x.id===q.id),'sites does not clone saved records');
}
assert.equal(isCorePlot({kind:'residence',x:80,z:0,door:p(80,0)}),false);
assert.equal(isCompactSite({kind:'residence',x:80,z:0,door:p(80,0)}),false);
assert.equal(isCompactSite({kind:'residence',x:5,z:0,door:p(0,0)}),true);

const raw=rawBaseStreets(initial),visible=baseStreets(initial),graph=network(initial);
assert.equal(raw.length,visible.length);assert.equal(new Set(raw.map(r=>r.baseId)).size,raw.length);
assert.ok(raw.every(r=>r.from===0&&r.to===1&&Math.abs(distance(r.a,r.b)-6)<1e-8));
assert.ok(graph.isSegmentValid(p(0,-18),p(0,18)));
assert.ok(graph.isSegmentValid(p(-12,-4),p(12,-4)));
assert.ok(graph.isSegmentValid(p(-12,4),p(12,4)));
assert.ok(graph.junctions.some(q=>distance(q,p(12,4))<1e-7),'new cross-street connects to the middle of an old edge');
assert.ok(graph.junctions.some(q=>distance(q,p(0,-4))<1e-7),'centre cross-street cuts the vertical axis');
const resident=sites(initial).find(q=>q.resident);
for(const dest of six){
 const route=graph.route(resident,[dest]);assert.ok(route,'reachable original service '+dest.kind);
 assert.deepEqual(route.path.at(-1),siteDoor(dest,initial));assert.ok(graph.isPathValid(route.path));
}
assert.deepEqual(initial,original,'building the graph/reading positions does not migrate or edit addresses');
assert.equal(rawBaseStreets({radius:0,gridRadius:0,plots:[]}).length,0,'synthetic empty worlds do not acquire the starter centre');

const selected=section(initial,p(0,0));
assert.ok(selected);assert.equal(selected.source,'base');close(selected.selected.length,8);
assert.deepEqual([selected.selected.path[0],selected.selected.path.at(-1)].map(q=>q.z).sort((a,b)=>a-b),[-4,4]);
assert.equal(selected.baseRoadCuts.length,2,'a real section may span multiple stable base edges');
const removed=revision(initial,selected,null,false);
assert.equal(removed.error,undefined);assert.equal(removed.cost,0);
assert.ok(removed.isolated>0,'predict the lost veterinary access');
const edited={...initial,roads:removed.roads,baseRoadCuts:removed.baseRoadCuts},after=network(edited);
assert.equal(after.isSegmentValid(p(0,-3),p(0,3)),false);
assert.equal(after.isSegmentValid(p(0,-18),p(0,-4)),true,'unselected adjoining base portion survives');
assert.equal(after.isSegmentValid(p(0,4),p(0,18)),true);
assert.equal(after.locate(p(0,0)),null,'no implicit street remains under the removed section');
assert.equal(after.routeFrom(p(0,0),[resident]),null,'car on removed road is not snapped to another one');
assert.equal(after.route(resident,[six.find(q=>q.kind==='vet')]),null);
assert.ok(after.route(resident,[six.find(q=>q.kind==='park')]),'another original address remains connected');
assert.equal(revision(edited,selected,null,false).error,'Выбери актуальный участок улицы','stale edit rejected after the cut');
assert.ok(revision({...initial,delivery:{}},selected,null,false).error,'active paid service route remains protected');

const rebuilt=revision(initial,selected,[p(0,-4),p(0,4)],false);
assert.equal(rebuilt.error,undefined);assert.ok(rebuilt.cost>0);assert.equal(rebuilt.roads.length,1);
assert.deepEqual(rebuilt.baseRoadCuts,removed.baseRoadCuts,'replacement is a custom street, not a resurrected hidden base edge');
const restoredGraph=network({...initial,roads:rebuilt.roads,baseRoadCuts:rebuilt.baseRoadCuts});
assert.ok(restoredGraph.isSegmentValid(p(0,-3),p(0,3)));
assert.ok(restoredGraph.route(resident,[six.find(q=>q.kind==='vet')]));
assert.ok(restoredGraph.routeFrom(p(0,0),[resident]),'stationary vehicle can resume once road exists at exactly its coordinate');
assert.equal(rebuilt.isolated,0);
assert.deepEqual(initial,original,'preview, demolition and replacement never mutate original town');

const merged=normalizeBaseRoadCuts([
 {...selected.baseRoadCuts[0],from:0,to:.5},{...selected.baseRoadCuts[0],from:.4,to:1},
]);
assert.deepEqual(merged,[{id:selected.baseRoadCuts[0].id,from:0,to:1}]);
assert.equal(normalizeBaseRoadCuts([{id:'base:0,0|10000,10000',from:0,to:1}]),null,'diagonal/malformed base edge cannot be hidden');
assert.equal(normalizeBaseRoadCuts([{id:selected.baseRoadCuts[0].id,from:.8,to:.2}]),null);
assert.deepEqual(normalizeBaseRoadCuts(undefined),[]);
const roundtrip=JSON.parse(JSON.stringify(edited));
assert.deepEqual(normalizeBaseRoadCuts(roundtrip.baseRoadCuts),edited.baseRoadCuts);
assert.equal(network(roundtrip).isSegmentValid(p(0,-3),p(0,3)),false,'base cuts survive JSON persistence');
const expanded={...edited,radius:4,gridRadius:4};
assert.equal(network(expanded).isSegmentValid(p(0,-3),p(0,3)),false,'stable base IDs survive grid expansion');
assert.ok(rawBaseStreets(expanded).some(q=>q.baseId===selected.baseRoadCuts[0].id));

const legacyOuter=section(initial,p(12,0));
assert.ok(legacyOuter&&legacyOuter.source==='base','the old outer streets are editable too');

// A new custom crossing subdivides an existing base edge into a short real
// section. It must be selectable/reconstructible instead of being mistaken for
// an entire generated road or rejected by the usual 2.5m new-build gesture.
const crossingRoad=road(p(20,2),p(28,2));
const crossing={...initial,roads:[crossingRoad]};
const short=section(crossing,p(24,1));
assert.ok(short&&short.source==='base');close(short.selected.length,2);
assert.equal(short.keep[0],crossingRoad,'original custom roads preserved by base edits');
const shortDelete=revision(crossing,short,null,false);
assert.ok(!shortDelete.error&&shortDelete.roads[0]===crossingRoad);
assert.equal(network({...crossing,roads:shortDelete.roads,baseRoadCuts:shortDelete.baseRoadCuts}).isSegmentValid(p(24,.2),p(24,1.8)),false);
const shortPath=[short.selected.path[0],short.selected.path.at(-1)];
const reloadedCut=JSON.parse(JSON.stringify({...crossing,roads:shortDelete.roads,baseRoadCuts:shortDelete.baseRoadCuts}));
const manual=roadProposal(reloadedCut,shortPath,false);
assert.equal(manual.error,undefined,'after reload the exact short saved gap can be manually restored');
assert.deepEqual(manual.path,shortPath);
const nearBoundary=shortPath.map(q=>p(q.x+.04,q.z+.03));
assert.deepEqual(roadProposal(reloadedCut,nearBoundary,false).path,shortPath,'near taps snap to exact saved cut boundaries');
assert.ok(roadProposal(reloadedCut,[p(24,.5),p(24,1.5)],false).error,'arbitrary subsegment inside the cut remains too short');
assert.ok(roadProposal(reloadedCut,[p(30,3),p(31,3)],false).error,'arbitrary new tiny road remains invalid');
assert.ok(roadProposal(reloadedCut,[shortPath[0],p(24,1),shortPath[1]],true).error,'short multi-point curve cannot use the exception');
const shortRedraw=revision(crossing,short,shortPath,false);
assert.equal(shortRedraw.error,undefined);assert.equal(shortRedraw.roads[0],crossingRoad);
assert.ok(network({...crossing,roads:shortRedraw.roads,baseRoadCuts:shortRedraw.baseRoadCuts}).isSegmentValid(p(24,.2),p(24,1.8)));

// The old "protected centre" rectangle is gone. Real occupied footprints
// still stop construction, and an explicitly removed building frees space.
assert.ok(roadProposal(initial,[p(-9,0),p(-2,0)],false).error,'cannot cut through the active player house');
const freed=structuredClone(initial);
const player=freed.plots.find(q=>q.kind==='player');player.removed=true;
assert.equal(sites(freed).includes(player),false);
assert.ok(!roadProposal(freed,[p(-9,0),p(-2,0)],false).error,'former parcel can now be used, no blanket historic-centre prohibition');
const moved=freed.plots.find(q=>q.kind==='vet');Object.assign(moved,{wx:37.45,wz:0,door:p(36,0),angle:-Math.PI/2});
assert.deepEqual(position(moved),p(37.45,0));assert.deepEqual(siteDoor(moved,freed),p(36,0));
assert.equal(moved.id,CORE_SITE_LAYOUT.vet.plotId,'moving a core building keeps saved address identity');
assert.ok(network(freed).route(sites(freed).find(q=>q.resident),[moved]));
// Compact rectangles are wider/deeper than an inscribed circle; check
// both orientations so a close custom-road frontage cannot overlap its
// existing neighbor along the longer dimension.
const existing={id:'site-1',kind:'residence',x:0,z:0,door:p(0,-5.45),angle:0};
const parcelTown={radius:0,gridRadius:0,plots:[],frontages:[existing],roads:[road(p(-10,.65),p(10,.65))]};
assert.ok(frontage(parcelTown,'market',p(0,6.1)).error,'oriented compact footprints overlap despite a 6.1m centre gap');
const clearParcel={...parcelTown,roads:[road(p(-10,1.55),p(10,1.55))]};
assert.ok(frontage(clearParcel,'market',p(0,7)).site,'non-overlapping compact footprints remain buildable');
console.log('Editable original streets: six real entrances, base sections/cuts, rebuild/undo snapshot, short junction sections, preserved custom roads, JSON/radius stability and occupied-centre validation OK.');
