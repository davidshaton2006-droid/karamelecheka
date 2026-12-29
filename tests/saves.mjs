import assert from 'node:assert/strict';
import {ensureTown,buildResidence,expandTown,construct,grow,dispatchOptions,startTrip} from '../dist/town.js';
import {openSaveStore,SAVE_KEY,BACKUP_KEY,RAW_BACKUP_KEY,SCHEMA_VERSION} from '../dist/save-store.js';
const now=()=>1700000000000;
let id=0;
const newPet=(species='cat')=>({id:'pet'+(++id),species,name:'Карамелька',breed:'Домашняя',coat:'Карамельный',trait:'Ласковый',house:0,age:.6,xp:0,needs:{food:75,water:80,clean:72,mood:83,health:100},location:'home',missing:false,hotelUntil:0,outfit:'Без одежды',care:0});
const fresh=()=>({coins:350,last:now(),pets:[newPet()],active:null,house:0,houses:[{name:'Мой домик',level:1,feeder:false,waterer:false,bed:false,toy:false,unlocked:true},{name:'Садовый домик',level:1,feeder:false,waterer:false,bed:false,toy:false,unlocked:false}],tasks:{day:'',counts:{},claimed:[]},lifetime:{care:0,earned:0,walk:0,blocks:0},inventory:['Без одежды'],record:0,block:null});
function legacy(){const s=fresh();s.active=s.pets[0].id;s.pets[0].name='Тест';s.pets[0].xp=100;s.coins=901;s.pets[0].absenceHours=12;s.pets[0].lastWalkAt=now()-60;s.houses[0].feederUntil=now()+1000;s.unknown={keep:true};return s;}
function storage(initial=null){const data=new Map(initial===null?[]:[[SAVE_KEY,initial]]);return {data,fail:null,getItem(k){return data.get(k)??null},setItem(k,v){if(this.fail===k)throw Error('QuotaExceededError');data.set(k,String(v));}}}
const open=(s,locks=null)=>openSaveStore({storage:s,fresh,newPet,now,locks});
const valid=legacy(),raw=JSON.stringify(valid);
{
  const d=storage(raw),a=await open(d);
  assert.equal(a.issue,null);assert.equal(a.state.coins,901);assert.equal(a.state.pets[0].name,'Тест');
  assert.equal(a.state.pets[0].absenceHours,12);assert.equal(a.state.pets[0].lastWalkAt,now()-60);
  assert.equal(a.state.houses[0].feederUntil,now()+1000);assert.deepEqual(a.state.unknown,{keep:true});
  assert.equal(a.save(a.state),true);assert.equal(d.getItem(RAW_BACKUP_KEY),raw);
  const saved=JSON.parse(d.getItem(SAVE_KEY));assert.equal(saved.schemaVersion,SCHEMA_VERSION);assert.equal(saved.revision,1);assert.equal(d.getItem(BACKUP_KEY),d.getItem(SAVE_KEY));
  const b=await open(d);assert.equal(b.issue,null);assert.equal(b.state.coins,901);assert.equal(b.state.pets[0].xp,100);
}
{
  const malformed='{"coins":901',d=storage(malformed),a=await open(d);
  assert.equal(a.issue.kind,'repair');assert.equal(a.issue.newGame,true);assert.equal(a.save(a.state),false);assert.equal(d.getItem(SAVE_KEY),malformed);
  assert.equal(a.exportRaw(),malformed);assert.equal(a.recover(a.state),true);assert.equal(d.getItem(RAW_BACKUP_KEY),malformed);assert.equal(JSON.parse(d.getItem(SAVE_KEY)).coins,350);
}
{
  const p=legacy();delete p.last;delete p.tasks;delete p.pets[0].needs.water;delete p.houses[1];p.houses=p.houses.filter(Boolean);
  const r=JSON.stringify(p),d=storage(r),a=await open(d);
  assert.equal(a.issue.kind,'repair');assert.equal(a.state.coins,901);assert.equal(a.state.last,now());assert.equal(a.state.pets[0].needs.water,80);assert.equal(a.state.houses.length,2);
  assert.equal(d.getItem(SAVE_KEY),r);assert.equal(d.getItem(RAW_BACKUP_KEY),r);assert.equal(a.recover(a.state),true);assert.equal(d.getItem(RAW_BACKUP_KEY),r);assert.equal(JSON.parse(d.getItem(SAVE_KEY)).coins,901);
}
{
  const p=legacy();p.schemaVersion=SCHEMA_VERSION+1;const r=JSON.stringify(p),d=storage(r),a=await open(d);
  assert.equal(a.issue.kind,'future');assert.equal(a.save(a.state),false);assert.equal(a.recover(a.state),false);assert.equal(d.getItem(SAVE_KEY),r);
}
{
  // Preserve unknown future backup formats even if the primary is an older compatible record.
  const d=storage(raw),future=JSON.stringify({...legacy(),schemaVersion:SCHEMA_VERSION+1});
  d.setItem(BACKUP_KEY,future);const a=await open(d);
  assert.equal(a.issue.kind,'future');assert.equal(a.save(a.state),false);
  assert.equal(d.getItem(SAVE_KEY),raw);assert.equal(d.getItem(BACKUP_KEY),future);
}
{
  const d=storage(raw),a=await open(d);a.state.coins+=100;assert.equal(a.save(a.state),true);const current=d.getItem(SAVE_KEY);
  d.setItem(SAVE_KEY,'malformed');const b=await open(d);assert.equal(b.issue.fromBackup,true);assert.equal(b.state.coins,1001);assert.equal(b.recover(b.state),true);assert.equal(JSON.parse(d.getItem(SAVE_KEY)).coins,1001);
  // A legacy client can still overwrite the primary key, but not the independent v2 backup.
  d.setItem(SAVE_KEY,raw);const c=await open(d);assert.equal(c.issue.fromBackup,true);assert.equal(c.state.coins,1001);assert.notEqual(d.getItem(SAVE_KEY),current);
}
{
  // Older code preserves additive metadata but can overwrite with the same revision.
  const d=storage(raw),a=await open(d);assert.equal(a.save(a.state),true);
  const backup=d.getItem(BACKUP_KEY),changed=JSON.parse(backup);changed.coins=777;
  const primary=JSON.stringify(changed);d.setItem(SAVE_KEY,primary);
  const b=await open(d);assert.equal(b.issue.kind,'repair');assert.equal(b.issue.divergent,true);
  assert.equal(b.state.coins,901);assert.equal(b.alternative.coins,777);assert.equal(d.getItem(SAVE_KEY),primary);
  assert.equal(b.recover(b.alternative),true);assert.equal(JSON.parse(d.getItem(SAVE_KEY)).coins,777);
  assert.ok([...d.data.values()].includes(primary));assert.ok([...d.data.values()].includes(backup));
}
{
  const unsafe=legacy();unsafe.pets[0].id='"><img src=x>';unsafe.active=unsafe.pets[0].id;
  const d=storage(JSON.stringify(unsafe)),a=await open(d);
  assert.equal(a.issue.kind,'repair');assert.match(a.state.pets[0].id,/^[A-Za-z0-9_-]+$/);
  assert.equal(a.state.active,a.state.pets[0].id);
}

{
  const d=storage(raw),a=await open(d);d.fail=RAW_BACKUP_KEY;assert.equal(a.save(a.state),false);assert.equal(a.issue.kind,'write');assert.equal(d.getItem(SAVE_KEY),raw);d.fail=null;assert.equal(a.retry(a.state),true);
  const old=d.getItem(SAVE_KEY);a.state.coins+=50;d.fail=SAVE_KEY;assert.equal(a.save(a.state),false);assert.equal(a.issue.kind,'write');assert.equal(d.getItem(SAVE_KEY),old);assert.equal(JSON.parse(d.getItem(BACKUP_KEY)).coins,951);d.fail=null;assert.equal(a.retry(a.state),true);assert.equal(JSON.parse(d.getItem(SAVE_KEY)).coins,951);
}
{
  const a=await open(()=>{throw Error('storage disabled')});assert.equal(a.issue.kind,'unavailable');assert.equal(a.save(a.state),false);
}
{
  const d=storage(raw),a=await open(d),b=await open(d);a.state.coins+=100;assert.equal(a.save(a.state),true);
  b.state.pets[0].name='устаревшая вкладка';assert.equal(b.save(b.state),false);assert.equal(b.issue.kind,'conflict');assert.equal(JSON.parse(d.getItem(SAVE_KEY)).coins,1001);
  assert.equal(JSON.parse(b.exportProgress(b.state)).pets[0].name,'устаревшая вкладка');
  d.setItem(SAVE_KEY,raw);assert.equal(a.check(),false);assert.equal(a.issue.kind,'conflict');
}
{
  let occupied=false;
  const locks={async request(key,options,fn){assert.equal(key,SAVE_KEY);if(occupied)return fn(null);occupied=true;try{return await fn({name:key})}finally{occupied=false;}}};
  const d=storage(raw),a=await open(d,locks),b=await open(d,locks);assert.equal(a.mode,'lock');assert.equal(b.issue.kind,'busy');assert.equal(b.save(b.state),false);
  assert.equal(a.save(a.state),true);a.close();await Promise.resolve();const c=await open(d,locks);assert.equal(c.mode,'lock');assert.equal(c.issue,null);c.close();
}
{
  // Reject invalid runtime state instead of writing over the last good record.
  const d=storage(raw),a=await open(d);assert.equal(a.save(a.state),true);const current=d.getItem(SAVE_KEY);a.state.pets[0].needs.food=NaN;
  assert.equal(a.save(a.state),false);assert.equal(a.issue.kind,'state');assert.equal(d.getItem(SAVE_KEY),current);
}
{
  const d=storage(raw),a=await open(d);assert.equal(a.issue,null);
  const town=ensureTown(a.state);assert.equal(town.radius,2);
  const free=town.plots.find(p=>p.kind==='vacant');assert.ok(buildResidence(a.state,free.id).ok);
  assert.ok(expandTown(a.state).ok);const coins=a.state.coins,plots=structuredClone(a.state.town);
  assert.equal(a.save(a.state),true);const b=await open(d);assert.equal(b.issue,null);
  assert.equal(b.state.coins,coins);assert.equal(b.state.pets[0].name,'Тест');assert.deepEqual(b.state.town,plots);
}
{
  const p=legacy();p.town={version:999,radius:8,plots:[]};const r=JSON.stringify(p),d=storage(r),a=await open(d);
  assert.equal(a.issue.kind,'future');assert.equal(a.save(a.state),false);assert.equal(d.getItem(SAVE_KEY),r);
}
{
  const p=legacy();p.town={version:1,radius:2,plots:[]};const r=JSON.stringify(p),d=storage(r),a=await open(d);
  assert.equal(a.issue.kind,'repair');assert.equal(a.state.coins,901);assert.equal(d.getItem(SAVE_KEY),r);assert.ok(a.state.town.plots.length>0);
  assert.equal(a.recover(a.state),true);assert.equal(d.getItem(RAW_BACKUP_KEY),r);
}
console.log('Save migration, recovery, storage failures and concurrent writers: OK');

{
  // 0.6.0-sized city: retain existing roads, occupied frontage, an active
  // delivery, optional transport metadata and player progress across 0.6.1.
  const p=legacy();p.coins=3000;p.schemaVersion=SCHEMA_VERSION;p.revision=42;
  const t=ensureTown(p),road=(a,b)=>({kind:'avenue',points:[{x:a[0],z:a[1]},{x:b[0],z:b[1]}]});
  assert.ok(construct(p,road([36,0],[84,0])).ok);
  assert.ok(construct(p,{kind:'housing',point:{x:52,z:4}},1000).ok);
  grow(t,6000);grow(t,14000);grow(t,33000);
  assert.ok(t.frontages?.length>0,'established family homes');
  assert.ok(construct(p,{kind:'housing',point:{x:52,z:-5}},40000).ok);
  const job=dispatchOptions(t)[0];assert.ok(job);assert.ok(startTrip(t,job.homeId,now()));
  t.optionalTransport={keep:true};t.roads[0].legacyMetadata='untouched';t.frontages[0].resident.optionalNote='preserve';
  const old=JSON.stringify(p),expected=JSON.parse(old),d=storage(old);d.setItem(BACKUP_KEY,old);
  const a=await open(d);assert.equal(a.issue,null);
  assert.equal(a.state.coins,p.coins);assert.deepEqual(a.state.town,expected.town);
  assert.equal(a.state.pets[0].name,'Тест');assert.ok(a.save(a.state));
  const b=await open(d);assert.equal(b.issue,null);
  assert.equal(b.state.revision,43);assert.equal(b.state.coins,p.coins);
  assert.equal(b.state.pets[0].xp,100);assert.deepEqual(b.state.town,expected.town);
}
console.log('0.6.0 developed town, active service and optional transport data survive save roundtrip');
