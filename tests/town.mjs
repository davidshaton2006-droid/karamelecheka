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
assert.equal(MAX_TOWN_RADIUS,4);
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
  radius:2,plots:25,residences:6,residents:6,pets:6,vacant:13,capacity:19,maxRadius:4,buildCost:150,expandCost:240,canExpand:true,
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
assert.equal(expansionCost(4),null);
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
assert.equal(townStats(city).expandCost,null);
assert.equal(townStats(city).canExpand,false);
const atCap=clone(city);
assert.deepEqual(expandTown(city),{ok:false,reason:'max-radius'});
assert.deepEqual(city,atCap);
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
for(const town of [{...createTown(),version:2},{...createTown(),radius:5}]){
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
