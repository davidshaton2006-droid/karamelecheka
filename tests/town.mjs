import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {
  TILE_SPACING, TOWN_SCHEMA_VERSION, START_TOWN_RADIUS, MAX_TOWN_RADIUS,
  RESIDENCE_COST, createTown, normalizeTown, ensureTown,
  expansionCost, buildResidence, expandTown, townStats,
} from '../dist/town.js';
import {openSaveStore,SAVE_KEY} from '../dist/save-store.js';

const clone=structuredClone;
const firstVacant=state=>ensureTown(state).plots.find(plot=>plot.kind==='vacant');
function assertGrid(town) {
  const count=(town.radius*2+1)**2;
  assert.equal(town.plots.length,count);
  assert.equal(new Set(town.plots.map(p=>p.id)).size,count);
  assert.equal(new Set(town.plots.map(p=>p.x+':'+p.z)).size,count);
  const residents=town.plots.filter(p=>p.kind==='residence').map(p=>p.resident);
  assert.ok(residents.every(r=>r && r.pet && ['cat','dog'].includes(r.pet.species)));
  assert.equal(new Set(residents.map(r=>r.id)).size,residents.length,'distinct resident IDs');
  assert.equal(new Set(residents.map(r=>r.pet.id)).size,residents.length,'one distinct pet per resident');
  assert.equal(new Set(residents.map(r=>r.name)).size,residents.length,'distinct resident names at milestone size');
  for(const p of town.plots){
    assert.ok(Number.isInteger(p.x)&&Number.isInteger(p.z)&&Math.max(Math.abs(p.x),Math.abs(p.z))<=town.radius);
    assert.equal(p.id,'plot:'+p.x+':'+p.z);
    if(p.kind==='vacant')assert.equal(p.level,0);
    else assert.ok(p.level>=1);
    if(p.kind!=='residence')assert.equal(p.resident,undefined);
  }
  for(const kind of ['player','home2','park','shop','vet','hotel']){
    assert.equal(town.plots.filter(p=>p.kind===kind).length,1,'one reserved '+kind);
  }
}

assert.equal(TILE_SPACING,12);
assert.equal(START_TOWN_RADIUS,2);
assert.equal(MAX_TOWN_RADIUS,12);
const legacy={coins:350,pets:[{id:'p1',name:'Мурка'}],houses:[{level:3},{level:2}],inventory:['Мятный шарф'],other:{future:'keep'}};
const legacyBefore=clone(legacy);
const initial=ensureTown(legacy);
assert.deepEqual(initial,createTown());
assert.equal(initial.version,TOWN_SCHEMA_VERSION);
assertGrid(initial);
for(const [field,value] of Object.entries(legacyBefore))assert.deepEqual(legacy[field],value,'legacy field unchanged: '+field);
assert.equal(ensureTown(legacy),initial,'idempotent valid initialization');
assert.equal(new Set(initial.plots.filter(p=>p.resident).map(p=>p.resident.pet.species)).size,2,'starter residents have both cats and dogs');
assert.deepEqual(townStats(legacy),{
  radius:2,plots:25,residences:6,residents:6,pets:6,vacant:13,capacity:19,maxRadius:12,buildCost:150,expandCost:240,canExpand:true,
});
assert.equal(normalizeTown(undefined).repaired,false,'missing town is legitimate legacy migration');
assert.equal(normalizeTown(initial).repaired,false);

// A paid build changes precisely one plot, creates exactly one NPC + pet and
// debits the wallet once, without touching player-owned pet or house records.
const vacant=firstVacant(legacy),otherPlots=initial.plots.filter(p=>p.id!==vacant.id);
const built=buildResidence(legacy,vacant.id);
assert.equal(built.ok,true);
assert.equal(built.cost,RESIDENCE_COST);
assert.equal(legacy.coins,200);
assert.equal(built.plot.id,vacant.id);
assert.equal(built.plot.kind,'residence');
assert.equal(built.plot.resident.id,'resident:'+vacant.x+':'+vacant.z);
assert.equal(built.plot.resident.pet.id,'pet:'+vacant.x+':'+vacant.z);
assertGrid(legacy.town);
assert.deepEqual(legacy.town.plots.filter(p=>p.id!==vacant.id),otherPlots);
assert.deepEqual(legacy.pets,legacyBefore.pets);
assert.deepEqual(legacy.houses,legacyBefore.houses);
assert.deepEqual(legacy.inventory,legacyBefore.inventory);
const afterBuilt=clone(legacy);
assert.deepEqual(buildResidence(legacy,vacant.id),{ok:false,reason:'occupied'});
assert.deepEqual(buildResidence(legacy,'plot:0:0'),{ok:false,reason:'occupied'});
assert.deepEqual(buildResidence(legacy,'plot:999:999'),{ok:false,reason:'invalid-plot'});
assert.deepEqual(expandTown(legacy),{ok:false,reason:'insufficient-coins',cost:240});
assert.deepEqual(legacy,afterBuilt,'failed actions leave legacy progress and wallet unchanged');
const poor={coins:RESIDENCE_COST-1,town:createTown()};
const poorBefore=clone(poor);
assert.deepEqual(buildResidence(poor,firstVacant(poor).id),{ok:false,reason:'insufficient-coins',cost:150});
assert.deepEqual(poor,poorBefore);
for(const balance of [NaN,Infinity,-1,Number.MAX_SAFE_INTEGER+1,'350']){
  const state={coins:balance,town:createTown()},before=clone(state);
  assert.deepEqual(expandTown(state),{ok:false,reason:'invalid-state'});
  assert.deepEqual(buildResidence(state,firstVacant(state).id),{ok:false,reason:'invalid-state'});
  assert.deepEqual(state,before);
}
assert.deepEqual(buildResidence(null,'plot:0:0'),{ok:false,reason:'invalid-state'});
assert.equal(ensureTown(null),null);
assert.equal(townStats(null),null);

// Expansion creates only the new vacant perimeter; all existing residence
// addresses, IDs, pets and levels survive both steps and JSON persistence.
const city={coins:1000,town:clone(legacy.town)};
const originalPlots=clone(city.town.plots);
assert.equal(expansionCost(2),240);
assert.equal(expansionCost(3),380);
assert.equal(expansionCost(4),520);
assert.deepEqual(expandTown(city),{ok:true,cost:240,radius:3});
assert.equal(city.coins,760);
assertGrid(city.town);
assert.equal(city.town.plots.length,49);
assert.equal(city.town.plots.filter(p=>Math.max(Math.abs(p.x),Math.abs(p.z))===3&&p.kind==='vacant').length,24);
assert.deepEqual(city.town.plots.slice(0,25),originalPlots);
const beforeSecond=clone(city.town.plots);
assert.deepEqual(expandTown(city),{ok:true,cost:380,radius:4});
assertGrid(city.town);
assert.equal(city.town.plots.length,81);
assert.equal(city.coins,380);
assert.deepEqual(city.town.plots.slice(0,49),beforeSecond);
assert.equal(townStats(city).expandCost,520);
const broad=clone(city);
broad.coins=100000;
while(broad.town.radius<MAX_TOWN_RADIUS)assert.ok(expandTown(broad).ok);
assert.equal(broad.town.plots.length,625);
assert.deepEqual(expandTown(broad),{ok:false,reason:'max-radius'});
assert.equal(normalizeTown(broad.town).repaired,false);
const reload=JSON.parse(JSON.stringify(city));
assert.deepEqual(ensureTown(reload),city.town);
assert.equal(townStats(reload).residences,7);
assert.equal(normalizeTown(reload.town).repaired,false);

// Corruption preserves every usable coordinate and resident identity and
// is surfaced explicitly to save recovery, rather than silently resetting
// the town or the player's old save. Unknown future data must remain raw.
const broken=clone(city.town);
const preserved=broken.plots.find(p=>p.kind==='residence');
preserved.level=4;preserved.resident.name='Мой любимый сосед';preserved.resident.pet.name='Карамель';
preserved.extra={keep:true};
broken.plots=broken.plots.filter(p=>p.id!=='plot:4:4');
broken.plots.push({id:'invalid',x:2,z:2,kind:'vacant',level:0});
broken.plots.push({id:'bad',x:0,z:0,kind:'residence',level:8,resident:{}});
const beforeBroken=clone(broken);
const repair=normalizeTown(broken);
assert.equal(repair.repaired,true);
assert.equal(repair.unsupported,false);
assertGrid(repair.town);
assert.deepEqual(repair.town.plots.find(p=>p.id===preserved.id),preserved);
assert.deepEqual(broken,beforeBroken,'normalization does not mutate user data');
const damagedState={coins:1000,town:broken};
assert.deepEqual(expandTown(damagedState),{ok:false,reason:'invalid-state'});
assert.equal(damagedState.coins,1000);
for(const town of [{...createTown(),version:2},{...createTown(),radius:13}]){
  const state={coins:1000,town};
  const result=normalizeTown(town);
  assert.equal(result.unsupported,true);
  assert.equal(ensureTown(state).radius,2,'unsupported data provides a safe temporary preview');
  assert.equal(state.town,town,'future raw data must not be overwritten by a preview');
  assert.deepEqual(buildResidence(state,'plot:-2:-2'),{ok:false,reason:'invalid-state'});
  assert.deepEqual(expandTown(state),{ok:false,reason:'invalid-state'});
  assert.equal(state.coins,1000);
}

// Test the actual save-store, not just JSON roundtrip. A real 0.2.9 shape
// migrates to town state without losing its pre-existing house/pet/coins.
const now=()=>Date.UTC(2026,0,1);
const newPet=()=>({
  id:'p1',species:'cat',name:'Мурка',breed:'Домашняя',coat:'Карамельный',
  trait:'Ласковый',house:0,age:.6,xp:144,needs:{food:75,water:80,clean:72,mood:83,health:100},
  location:'home',missing:false,hotelUntil:0,outfit:'Без одежды',care:12,
});
const fresh=()=>({
  coins:1000,last:now(),pets:[newPet()],active:'p1',house:0,
  houses:[{name:'Мой домик',level:3,feeder:true,waterer:false,bed:false,toy:false,unlocked:true},
    {name:'Садовый домик',level:2,feeder:false,waterer:false,bed:true,toy:false,unlocked:true}],
  tasks:{day:'2026-01-01',counts:{},claimed:[]},lifetime:{care:12,earned:0,walk:0,blocks:0},
  inventory:['Без одежды','Мятный шарф'],record:0,block:null,
});
const raw=fresh(),map=new Map([[SAVE_KEY,JSON.stringify(raw)]]);
const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
const options={storage,newPet,fresh,now};
const store=await openSaveStore(options);
assert.equal(store.issue,null,'valid legacy save needs no recovery prompt');
const paid=buildResidence(store.state,firstVacant(store.state).id);
assert.equal(paid.ok,true);
assert.equal(expandTown(store.state).ok,true);
assert.equal(store.save(store.state),true);
store.close();
const reopened=await openSaveStore(options);
assert.equal(reopened.issue,null);
assert.equal(reopened.state.coins,610);
assert.deepEqual(reopened.state.pets,raw.pets);
assert.deepEqual(reopened.state.houses,raw.houses);
assert.deepEqual(reopened.state.inventory,raw.inventory);
assertGrid(ensureTown(reopened.state));
assert.equal(townStats(reopened.state).residents,7);
assert.equal(townStats(reopened.state).radius,3);
assert.equal(reopened.state.town.plots.find(p=>p.id===paid.plot.id).resident.pet.id,paid.plot.resident.pet.id);
reopened.close();

// Exercise a fully occupied maximum district, then report a deterministic
// data-level benchmark; no fragile millisecond assertion on shared CI hosts.
// Future rendering should stream chunks rather than build all plots per frame.
const maximum={coins:100000,town:createTown()};
expandTown(maximum);expandTown(maximum);
for(const p of maximum.town.plots.filter(p=>p.kind==='vacant')){
  assert.equal(buildResidence(maximum,p.id).ok,true);
}
assertGrid(maximum.town);
assert.equal(townStats(maximum).residences,75);
assert.equal(townStats(maximum).vacant,0);
assert.ok(JSON.stringify(maximum.town).length<50000,'bounded persisted town size');
const benchmark=state=>{
  let accumulator=0;
  const start=performance.now();
  for(let i=0;i<1000;i++){
    const normalized=normalizeTown(state.town);
    assert.equal(normalized.repaired,false);
    accumulator+=townStats(state).plots;
  }
  return {ms:Math.round((performance.now()-start)*10)/10,accumulator};
};
const small=benchmark({town:createTown()}),large=benchmark(maximum);
assert.equal(small.accumulator,25000);
assert.equal(large.accumulator,81000);
console.log('Town: deterministic residents, 25→49→81 plots, wallet checks, recovery, save-store roundtrip OK');
console.log('Town data benchmark: 1000 validate+stats loops, 25 plots '+small.ms+' ms; 81 fully built plots '+large.ms+' ms; saved town '+JSON.stringify(maximum.town).length+' JS chars (not renderer FPS).');

import {projects,develop,relocate,upgradeLot,streetPlan,pave,serve,requestFor,mission,recordGoal,claimGoal,budget} from '../dist/town.js';
const sim={town:createTown(),coins:5000};
const first='plot:0:-2',last='plot:2:-2';
assert.equal(streetPlan(sim.town,first,last).cost,135);
assert.equal(streetPlan(sim.town,first,'plot:0:1'),null);
sim.coins=134;
assert.equal(pave(sim,first,last).ok,false);
assert.equal(sim.coins,134);
sim.coins=5000;
assert.equal(pave(sim,first,last).cost,135);
assert.equal(pave(sim,first,last).ok,false);
assert.equal(sim.coins,4865);
for(const kind of Object.keys(projects)){
 const id=sim.town.plots.find(p=>p.kind==='vacant').id;
 assert.ok(develop(sim,id,kind).ok);
 assert.equal(develop(sim,id,kind).ok,false);
 assert.ok(upgradeLot(sim,id).ok);
}
const original=sim.town.plots.find(p=>p.resident),dest=sim.town.plots.find(p=>p.kind==='vacant');
assert.ok(serve(sim,original.id,100));
assert.equal(serve(sim,original.id,110),null);
assert.ok(relocate(sim,original.id,dest.id).ok);
const moved=sim.town.plots.find(p=>p.id===dest.id);
assert.equal(moved.resident.pet.name,original.resident.pet.name);
assert.ok(requestFor(sim.town,moved,110).wait>0);
assert.equal(normalizeTown(JSON.parse(JSON.stringify(sim.town))).repaired,false);
for(let i=0;i<36;i++){
 const goal=mission(sim);assert.equal(claimGoal(sim),0);
 recordGoal(sim,goal.key,goal.target);assert.ok(claimGoal(sim)>0);
}
assert.equal(mission(sim).level,13);
const cash=budget(sim.town,1000);
assert.equal(budget(sim.town,121000).bank,cash.net*2);
assert.equal(budget(sim.town,121000).bank,cash.net*2);
assert.equal(budget(sim.town,99999999).bank,cash.net*62);

import {construct,design,startTrip,finishTrip,dispatchOptions} from '../dist/town.js';
import {network,snap,sampleRoute,frontage,roadProposal} from '../dist/streets.js';
const district={town:createTown(),coins:3000},town=district.town;
town.gridRadius=town.radius;
const road=(...coords)=>({kind:'avenue',points:coords.map(([x,z])=>({x,z})),curved:false});
const along=road([36,0],[62,0]),across=road([48,-20],[48,20]);
const nearEnd=snap(town,{x:35.72,z:.01});
assert.deepEqual(nearEnd,{x:36,z:0});
assert.equal(design(town,{...along,points:[nearEnd,along.points[1]]}).cost,42);
assert.equal(design(town,along).cost,42);
assert(construct(district,along).ok);
assert(construct(district,across).ok);
assert.deepEqual(snap(town,{x:52.25,z:.61}),{x:52.25,z:0});
assert(network(town).junctions.some(p=>p.x===48&&p.z===0));
assert(design(town,along).error);
assert(design(town,road([-18,0],[18,0])).error);
assert(design(town,road([22,22],[96,74])).error);
const arc={...road([48,20],[56,25],[65,22]),curved:true};
assert.ok(design(town,arc).path.length>3);
assert(construct(district,arc).ok);
assert(construct(district,{kind:'residence',point:{x:56.2,z:5}}).ok);
const home=town.frontages[0];
assert(Math.abs(home.x-56.2)<1e-6&&home.z>0);
assert(!construct(district,{kind:'market',point:{x:56.3,z:6}}).ok);
assert(design(town,road([52,5],[64,5])).error);
assert(construct(district,{kind:'clinic',point:{x:43,z:-14.75}}).ok);
const clinic=town.frontages[1];
const journey=network(town).route(home,[clinic]);
assert.ok(Math.abs(journey.length-22.95)<.00001);
assert.ok(journey.path.some(p=>p.x===48&&p.z===0));
assert.ok(sampleRoute(journey.path,10).z<0);
assert.equal(townStats(district).residents,7);
assert.equal(normalizeTown(JSON.parse(JSON.stringify(town))).repaired,false);
assert.equal(normalizeTown({...town,roads:[{}]}).unsupported,true);
const job=dispatchOptions(town)[0];
assert(startTrip(town,job.homeId,1000));assert(!startTrip(town,job.homeId,1000));
assert.equal(finishTrip(town,1001),null);
const resumed=JSON.parse(JSON.stringify(town));
assert.equal(normalizeTown(resumed).unsupported,false);
assert.equal(normalizeTown({...resumed,delivery:{...resumed.delivery,path:[]}}).unsupported,true);
assert.equal(finishTrip(resumed,1000+1000*job.seconds).reward,job.reward);
assert.equal(finishTrip(resumed,200000),null);
assert.equal(finishTrip(town,1000+1000*job.seconds).reward,job.reward);
const beforeMove=district.coins,movedId=home.id,movedResident=structuredClone(home.resident);
assert(construct(district,{kind:'residence',move:home.id,point:{x:56.2,z:-5}}).ok);
assert.equal(district.coins,beforeMove);
const movedFrontage=town.frontages.find(p=>p.id===movedId);assert.deepEqual(movedFrontage.resident,movedResident);assert(movedFrontage.z<0);
const insolvent={coins:0,town:structuredClone(town)},unpaid=structuredClone(insolvent);
assert.equal(construct(insolvent,road([48,-20],[48,-32])).ok,false);
assert.deepEqual(insolvent,unpaid);
console.log('Free build: crossing, bends, door projection, paid placement, routing and dispatch OK');

import {section,employment,commute} from '../dist/planning.js';
import {grow} from '../dist/town.js';
const live={coins:3000,town:createTown()},lt=live.town;
assert.equal(employment(lt).jobs.size,6);
assert(construct(live,road([36,0],[84,0])).ok);
assert(construct(live,road([72,-22],[72,22])).ok);
const segment=section(lt,{x:80,z:1});
assert.equal(segment.selected.length,12);
assert.equal(segment.keep.length,2);
assert.equal(section(lt,{x:12,z:3})?.source,'base','original streets are editable');
const reshape={kind:'edit',part:segment,redraw:true,curved:true,points:[{x:72,z:0},{x:83,z:4},{x:90,z:5}]};
assert(construct(live,reshape).ok);
assert.equal(lt.roads.length,3);
assert(lt.roads.at(-1).path.length>3);
assert(!construct(live,reshape).ok,'stale selection cannot be applied twice');
const housing={kind:'housing',point:{x:52,z:4}};
assert.equal(design(lt,housing).lots.length,3);
assert(construct(live,housing,1000).ok);
assert(!construct(live,housing,1000).ok);
assert(!construct(live,{kind:'clinic',point:housing.point}).ok);
grow(lt,6000);assert.equal(lt.zones[0].phase,1);
grow(lt,14000);assert.equal(lt.zones[0].phase,2);
assert.equal(normalizeTown(structuredClone(lt)).unsupported,false);
grow(lt,33000);
assert.equal(lt.frontages.length,3);
assert.equal(lt.zones.length,0);
const firstHome=lt.frontages[0],jobRoute=employment(lt).jobs.get(firstHome.id);
assert(jobRoute.length>0);
const states=new Set(Array.from({length:200},(_,i)=>commute(firstHome,jobRoute,i*1000).label));
assert.equal(states.size,4);
const remove={kind:'edit',part:section(lt,{x:40,z:0})};
assert.equal(design(lt,remove).lost,3);
assert.equal(design(lt,remove).isolated,3);
const oldBudget=budget(lt,33000);
assert(construct(live,remove).ok);
assert.equal(employment(lt).jobs.size,6);
assert.equal(townStats(live).residents,9);
assert(budget(lt,33000).income<oldBudget.income);
assert(construct(live,road([36,0],[72,0])).ok);
assert.equal(employment(lt).jobs.size,9);
assert(construct(live,{kind:'housing',point:{x:52,z:-5}},40000).ok);
grow(lt,90000);
assert(lt.zones.every(p=>p.wait));
assert(construct(live,{kind:'shops',point:{x:78,z:-13}},91000).ok);
grow(lt,130000);grow(lt,132000);grow(lt,170000);
assert(lt.frontages.some(p=>p.kind==='market'));
assert.equal(employment(lt).jobs.size,12);
assert.equal(townStats(live).pets,12);
assert(construct(live,road([10580,-20420],[10620,-20420])).ok);
assert(construct(live,{kind:'housing',point:{x:10600,z:-20423}},180000).ok);
grow(lt,280000);assert(lt.zones.some(p=>p.wait));
assert.equal(normalizeTown(JSON.parse(JSON.stringify(lt))).unsupported,false);
assert.equal(normalizeTown({...lt,zones:[{phase:3}]}).unsupported,true);
console.log('Open terrain, street sections, growth, jobs, clock, access loss, hiring and recovery OK');
