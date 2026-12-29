import assert from 'node:assert/strict';
import {createTown,normalizeTown,construct,design,upgradeLot,destroyLot,restoreLot,removedLots,isEssentialLot,dispatchOptions,startTrip,finishTrip} from '../dist/town.js';
import {sites,position,siteDoor,network,CORE_SITE_LAYOUT} from '../dist/streets.js';
import {openSaveStore,SAVE_KEY,BACKUP_KEY,SCHEMA_VERSION} from '../dist/save-store.js';

const now=()=>1700000000000;
const newPet=()=>({id:'p1',species:'cat',name:'Мурка',breed:'Домашняя',coat:'Карамельный',trait:'Ласковый',house:0,age:.6,xp:144,needs:{food:75,water:80,clean:72,mood:83,health:100},location:'home',missing:false,hotelUntil:0,outfit:'Без одежды',care:12});
const fresh=()=>({coins:1000,last:now(),pets:[newPet()],active:'p1',house:0,houses:[{name:'Мой домик',level:3,feeder:true,waterer:false,bed:false,toy:false,unlocked:true},{name:'Садовый домик',level:2,feeder:false,waterer:false,bed:true,toy:false,unlocked:true}],tasks:{day:'2026-01-01',counts:{},claimed:[]},lifetime:{care:12,earned:0,walk:0,blocks:0},inventory:['Без одежды','Мятный шарф'],record:0,block:null});
const storage=raw=>{const map=new Map([[SAVE_KEY,raw],[BACKUP_KEY,raw]]);return {map,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v))}};
const open=d=>openSaveStore({storage:d,fresh,newPet,now,locks:null});
// Actual saved 0.6.1 data shape, without edit overrides/cuts. Existing
// buildings, custom streets, resident identities and optional metadata stay.
const legacy={...fresh(),schemaVersion:SCHEMA_VERSION,revision:37,town:createTown()};
legacy.town.roads=[{path:[{x:36,z:0},{x:84,z:0}],length:48,metadata:'keep'}];
legacy.town.frontages=[{id:'site-1',kind:'market',level:2,x:52,z:5.45,door:{x:52,z:0},angle:Math.PI}];
legacy.town.bank=123;legacy.town.unknown={keep:true};
const raw=JSON.stringify(legacy),d=storage(raw),a=await open(d);
assert.equal(a.issue,null);assert.deepEqual(a.state.town,JSON.parse(raw).town,'ordinary old save without new fields is untouched');
const t=a.state.town,houseState=structuredClone(a.state.houses),petState=structuredClone(a.state.pets),balance=a.state.coins;
const required=sites(t).filter(isEssentialLot);assert.equal(required.length,6);
for(const p of required){
 const layout=CORE_SITE_LAYOUT[p.kind];
 assert.deepEqual(position(p),{x:layout.x,z:layout.z});
 assert.equal(p.id,layout.plotId);
 assert.ok(siteDoor(p,t));
 const snapshot=JSON.stringify(t);
 assert.equal(destroyLot(a.state,p.id).reason,'essential-lot');
 assert.equal(JSON.stringify(t),snapshot);
}
const vet=required.find(p=>p.kind==='vet'),vetGrid={x:vet.x,z:vet.z,id:vet.id},vetMove={kind:'vet',move:vet.id,point:{x:64,z:-6}};
assert.ok(design(t,vetMove).site,'preview required service');
assert.ok(construct(a.state,vetMove).ok,'move required service');
assert.deepEqual({x:vet.x,z:vet.z,id:vet.id},vetGrid);
assert.ok(vet.wx>50&&vet.wz<0);
assert.equal(sites(t).filter(p=>p.kind==='vet').length,1);
assert.equal(a.state.coins,balance);
assert.ok(network(t).locate(siteDoor(vet,t)));
assert.ok(upgradeLot(a.state,vet.id).ok);assert.equal(vet.level,2);assert.equal(a.state.coins,balance-60);
const player=required.find(p=>p.kind==='player'),playerID=player.id;
assert.ok(construct(a.state,{kind:'player',move:playerID,point:{x:76,z:6}}).ok);
assert.equal(player.id,playerID);
assert.deepEqual(a.state.houses,houseState);assert.deepEqual(a.state.pets,petState);
assert.equal(a.state.coins,balance-60);
const household=sites(t).find(p=>p.resident),homeID=household.id,residentID=household.resident.id,npcPetID=household.resident.pet.id;
assert.ok(construct(a.state,{kind:'residence',move:homeID,point:{x:48,z:-6}}).ok);
assert.equal(household.id,homeID);assert.equal(household.resident.id,residentID);assert.equal(household.resident.pet.id,npcPetID);
const oldHousePosition=position(household);
assert.ok(destroyLot(a.state,homeID).ok);
assert.equal(sites(t).some(p=>p.id===homeID),false);
assert.equal(removedLots(t).find(p=>p.id===homeID).resident.id,residentID);
assert.ok(restoreLot(a.state,homeID).ok);
assert.deepEqual(position(household),oldHousePosition);assert.equal(household.resident.pet.id,npcPetID);
const market=sites(t).find(p=>p.id==='site-1');assert.ok(destroyLot(a.state,market.id).ok);
assert.equal(sites(t).some(p=>p.id===market.id),false);
assert.equal(removedLots(t).find(p=>p.id===market.id).level,2);
assert.ok(restoreLot(a.state,market.id).ok);
assert.equal(sites(t).find(p=>p.id===market.id).level,2);
assert.ok(destroyLot(a.state,market.id).ok); // keep archived across restart
// Do not alter paid service endpoints or geometry while a courier is on
// its trip. None of these rejected edits changes the pending delivery.
const job=dispatchOptions(t)[0];assert.ok(job);assert.ok(startTrip(t,job.homeId,now()));
const inFlight=JSON.stringify(t);
assert.equal(construct(a.state,vetMove).reason,'active-delivery');
assert.equal(destroyLot(a.state,homeID).reason,'active-delivery');
assert.equal(restoreLot(a.state,market.id).reason,'active-delivery');
assert.equal(JSON.stringify(t),inFlight);
assert.ok(finishTrip(t,now()+job.seconds*1000));
// A well-formed dormant road cut is preserved even if the exact source road
// has changed in the meantime; malformed records are never silently dropped.
t.baseRoadCuts=[{id:'base:0,-60000|0,0',from:.2,to:.7}];
assert.equal(normalizeTown(t).unsupported,false);
assert.equal(normalizeTown(t).repaired,false);
const expectedTown=JSON.parse(JSON.stringify(t)),expectedBalance=a.state.coins;
assert.ok(a.save(a.state));a.close();
const b=await open(d);assert.equal(b.issue,null);assert.equal(b.state.revision,38);
assert.deepEqual(b.state.town,expectedTown);assert.equal(b.state.coins,expectedBalance);
assert.deepEqual(b.state.pets,petState);assert.deepEqual(b.state.houses,houseState);
assert.ok(removedLots(b.state.town).some(p=>p.id==='site-1'));
assert.equal(b.state.town.roads[0].metadata,'keep');
b.close();
for(const mutate of [
 t=>{const p=t.plots.find(q=>q.kind==='player');p.removed=true},
 t=>{const p=t.plots.find(q=>q.kind==='vet');p.wx=5;delete p.wz},
 t=>{t.baseRoadCuts=[{id:'not-a-road',from:0,to:1}]},
 t=>{t.baseRoadCuts=[{id:'base:0,-60000|0,0',from:.9,to:.2}]}
]){
 const corrupted=JSON.parse(raw);mutate(corrupted.town);const original=JSON.stringify(corrupted),s=storage(original),store=await open(s);
 assert.equal(store.issue.kind,'future','malformed edit data is unsupported, not silently erased');
 assert.equal(store.save(store.state),false);assert.equal(s.getItem(SAVE_KEY),original);assert.equal(s.getItem(BACKUP_KEY),original);
 store.close();
}
console.log('Core edit save: original identities, relocation, service upgrades, reversible demolition, road cuts and 0.6.1 player progress preserved');
