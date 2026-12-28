import assert from 'node:assert/strict';
import {simulate, refillDevice, remainingDeviceHours, recordParkVisit} from '../dist/simulation.js';
const HOUR=3600000, START=Date.UTC(2026,11,28), copy=structuredClone;
const pet=(id='one',extra={})=>({id,house:0,location:'home',missing:false,hotelUntil:0,trait:'Ласковый',age:.6,
  needs:{food:75,water:80,clean:72,mood:83,health:100},...extra});
const fresh=()=>({pets:[pet()],houses:[{feeder:false,waterer:false}]});
function run(state,steps,{offline=true,from=START}={}){let t=from;for(const hours of steps){const to=t+hours*HOUR;simulate(state,{from:t,to,offline});t=to}return state}
function compare(a,b,path='state'){
  if(typeof a==='number'&&typeof b==='number')assert.ok(Math.abs(a-b)<1e-7,`${path}: ${a} vs ${b}`);
  else if(a&&b&&typeof a==='object'&&typeof b==='object'){
    assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),path);
    for(const k of Object.keys(a))compare(a[k],b[k],path+'.'+k);
  }else assert.equal(a,b,path);
}
function invariant(base,hours,steps){const a=run(copy(base),[hours]),b=run(copy(base),steps);compare(a,b);return a}
const daily=fresh();
const one=invariant(daily,24,Array(24).fill(1));
invariant(daily,24,Array(48).fill(.5));
invariant(daily,24,[.1,1.3,4.7,2.1,8.5,7.3]);
assert.equal(one.pets[0].missing,true);
assert.ok(one.pets[0].needs.health>80 && one.pets[0].needs.health<100);
const active=run(copy(daily),Array(40).fill(1),{offline:false});
assert.equal(active.pets[0].missing,false);
assert.equal(active.pets[0].absenceHours,0);
const interrupted=run(copy(daily),[20]);
run(interrupted,[0],{offline:false,from:START+20*HOUR});
run(interrupted,[10],{from:START+20*HOUR});
assert.equal(interrupted.pets[0].missing,false);

for(const duration of [24,72,168]){
  const booking=fresh();
  Object.assign(booking.pets[0],{hotelUntil:START+duration*HOUR,location:'hotel'});
  booking.pets[0].needs.health=0;
  const exact=invariant(booking,duration,Array(duration*2).fill(.5)).pets[0];
  assert.equal(exact.location,'home');assert.equal(exact.hotelUntil,0);
  assert.equal(exact.needs.health,Math.min(100,duration*3));
  assert.equal(exact.absenceHours,0);
  const late=invariant(booking,duration+1,Array(duration+1).fill(1)).pets[0];
  assert.ok(late.needs.health>=Math.min(100,duration*3));
  assert.equal(late.absenceHours,1);assert.equal(late.missing,false);
}

const automated=fresh();
Object.assign(automated.houses[0],{feeder:true,waterer:true});
const after=invariant(automated,96,Array(96).fill(1));
invariant(automated,96,Array(192).fill(.5));
assert.equal(after.houses[0].feederUntil,START+72*HOUR);
assert.equal(after.houses[0].watererUntil,START+72*HOUR);
assert.ok(after.pets[0].needs.food<25);
assert.equal(remainingDeviceHours(after.houses[0],'feeder',START+96*HOUR),0);
refillDevice(after.houses[0],'feeder',START+96*HOUR);
assert.equal(remainingDeviceHours(after.houses[0],'feeder',START+96*HOUR),72);
assert.equal(remainingDeviceHours(after.houses[0],'waterer',START+96*HOUR),0);

const companions=fresh();
companions.pets.push(pet('two',{trait:'Независимый',needs:{food:5,water:10,clean:20,mood:20,health:20}}));
const many=invariant(companions,60,Array(120).fill(.5));
assert.equal(many.pets.length,2);
assert.equal(many.pets[1].missing,true);
assert.equal(many.pets[1].needs.health,0);
assert.ok(many.pets.every(p=>p.age>.6));

const walker=fresh().pets[0];
assert.equal(recordParkVisit(walker,'home',START),true);
assert.equal(recordParkVisit(walker,'park',START+120_000),false);
assert.equal(recordParkVisit(walker,'home',START+59_999),false);
assert.equal(recordParkVisit(walker,'city',START+60_000),true);
walker.missing=true;
assert.equal(recordParkVisit(walker,'city',START+120_000),false);
walker.missing=false;walker.location='hotel';
assert.equal(recordParkVisit(walker,'city',START+120_000),false);

const long=run(fresh(),[24*365*50]).pets[0];
assert.equal(long.needs.health,0); assert.equal(long.age,18); assert.equal(long.missing,true);
assert.ok(Object.values(long.needs).every(v=>v>=0&&v<=100));
console.log('Gameplay: deterministic offline simulation, hotel expiry, device refill, missing-pet conditions and park cooldown OK');
