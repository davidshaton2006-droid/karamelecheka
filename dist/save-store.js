import {normalizeTown} from './town.js?v=051';
export const SAVE_KEY = 'karamelecheka-v1';
export const BACKUP_KEY = SAVE_KEY + '.last-valid';
export const RAW_BACKUP_KEY = SAVE_KEY + '.raw-backup';
export const SCHEMA_VERSION = 2;

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const index = value => Number.isSafeInteger(value) && value >= 0;
const string = value => typeof value === 'string';
const nonempty = value => string(value) && value.length > 0;
const safeId = value => nonempty(value) && /^[A-Za-z0-9_-]+$/.test(value);
const boolean = value => typeof value === 'boolean';
const color = value => string(value) && /^#[0-9a-f]{6}$/i.test(value);

function normalize(input, fresh, newPet, now) {
  let repaired = false;
  const fallback = fresh();
  const pick = (value, valid, otherwise) => {
    if (valid(value)) return value;
    repaired = true;
    return otherwise;
  };
  if (!record(input)) return {state:fallback, repaired:true};
  const source = input;
  const state = {...source};
  const houseSource = pick(source.houses, value => Array.isArray(value) && value.length > 0, fallback.houses).slice();
  while(houseSource.length < fallback.houses.length){houseSource.push(fallback.houses[houseSource.length]);repaired=true;}
  state.houses = houseSource.map((value, i) => {
    const d = fallback.houses[i] || {...fallback.houses[0],name:'Дом № ' + (i+1)};
    const h = pick(value,record,d);
    const result = {...h,name:pick(h.name,nonempty,d.name),level:pick(h.level,v=>index(v)&&v>=1,d.level)};
    for (const k of ['feeder','waterer','bed','toy','unlocked']) result[k] = pick(h[k],boolean,d[k]);
    for (const k of ['feederUntil','watererUntil']) if (k in h) result[k] = pick(h[k],number,0);
    return result;
  });
  const petSource = pick(source.pets,value=>Array.isArray(value)&&value.length>0,fallback.pets);
  const used = new Set();
  state.pets = petSource.map(value => {
    const p = pick(value,record,fallback.pets[0]);
    const species = pick(p.species,v=>v==='cat'||v==='dog','cat');
    const d = newPet(species);
    let id = pick(p.id,v=>safeId(v)&&!used.has(v),d.id);
    while (used.has(id)) id += '_';
    used.add(id);
    const result = {...p,id,species};
    for (const k of ['name','breed','coat','trait','outfit']) result[k] = pick(p[k],nonempty,d[k]);
    for (const k of ['age','xp','care','hotelUntil']) result[k] = pick(p[k],number,d[k]);
    result.location=pick(p.location,v=>['home','hotel','park','city','shop','vet'].includes(v),d.location);
    result.missing=pick(p.missing,boolean,d.missing);
    result.house=pick(p.house,v=>index(v)&&v<state.houses.length,0);
    const needs=pick(p.needs,record,d.needs);
    result.needs={...needs};
    for (const k of ['food','water','clean','mood','health']) result.needs[k]=pick(needs[k],v=>number(v)&&v<=100,d.needs[k]);
    for (const k of ['absenceHours','lastWalkAt','skills']) if (k in p) result[k]=pick(p[k],number,0);
    return result;
  });
  state.active = pick(source.active,v=>nonempty(v)&&used.has(v),state.pets[0].id);
  state.house = pick(source.house,v=>index(v)&&v<state.houses.length,0);
  state.coins = pick(source.coins,number,fallback.coins);
  state.last = pick(source.last,number,now());
  state.record = pick(source.record,number,fallback.record);
  state.inventory = pick(source.inventory,v=>Array.isArray(v)&&v.every(string),fallback.inventory);
  const tasks = pick(source.tasks,record,fallback.tasks);
  const counts = pick(tasks.counts,record,{});
  state.tasks = {...tasks,day:pick(tasks.day,string,''),counts:Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,pick(v,number,0)])),claimed:pick(tasks.claimed,v=>Array.isArray(v)&&v.every(string),[])};
  const lifetime = pick(source.lifetime,record,fallback.lifetime);
  state.lifetime = {...lifetime};
  for (const k of ['care','earned','walk','blocks']) state.lifetime[k]=pick(lifetime[k],number,0);
  const validPiece = p=>p===null||(record(p)&&color(p.color)&&Array.isArray(p.shape)&&p.shape.length>0&&p.shape.length<=64&&p.shape.every(c=>Array.isArray(c)&&c.length===2&&c.every(n=>index(n)&&n<8)));
  const validBlock = b=>b===null||(record(b)&&Array.isArray(b.board)&&b.board.length===64&&b.board.every(c=>c===null||color(c))&&Array.isArray(b.pieces)&&b.pieces.length===3&&b.pieces.every(validPiece)&&['score','combo','paid'].every(k=>number(b[k]))&&boolean(b.over));
  state.block = pick(source.block,validBlock,null);
  state.schemaVersion = SCHEMA_VERSION;
  state.revision = source.schemaVersion===undefined ? 0 : pick(source.revision,index,0);
  const townResult=normalizeTown(source.town);
  state.town=townResult.town;
  return {state,repaired:repaired||townResult.repaired,unsupported:townResult.unsupported};
}

function parse(raw,fresh,newPet,now) {
  if(raw===null) {
    const state=fresh();
    state.active=state.active||state.pets[0].id;
    return {state:{...state,town:normalizeTown(state.town).town,schemaVersion:SCHEMA_VERSION,revision:0},kind:'new'};
  }
  let source;
  try {source=JSON.parse(raw)} catch {return {kind:'invalid'};}
  if(!record(source)) return {kind:'invalid'};
  if(source.schemaVersion!==undefined&&source.schemaVersion!==SCHEMA_VERSION) return {kind:'future'};
  const {state,repaired,unsupported}=normalize(source,fresh,newPet,now);
  if(unsupported)return {kind:'future'};
  return {state,kind:repaired?'partial':source.schemaVersion===undefined?'legacy':'valid'};
}

async function acquire(locks) {
  if(!locks||typeof locks.request!=='function') return {mode:'compare'};
  return new Promise(resolve=>{
    try {
      Promise.resolve(locks.request(SAVE_KEY,{mode:'exclusive',ifAvailable:true},lock=>{
        if(!lock){resolve({mode:'busy'});return;}
        return new Promise(release=>resolve({mode:'lock',release}));
      })).catch(()=>resolve({mode:'compare'}));
    } catch {resolve({mode:'compare'});}
  });
}

export async function openSaveStore({storage,fresh,newPet,now=()=>Date.now(),locks}) {
  const lock=await acquire(locks);
  let driver, expected=null, original=null, issue=null, archivePending=false, recoveryPending=false;
  let state=parse(null,fresh,newPet,now).state;
  let revision=0;
  let recoveredFromBackup=false, alternative=null, backupOriginal=null;
  try {
    driver=typeof storage==='function'?storage():storage;
    expected=driver.getItem(SAVE_KEY);
    original=expected;
    const saved=parse(expected,fresh,newPet,now);
    const backupRaw=driver.getItem(BACKUP_KEY);
    const backup=parse(backupRaw,fresh,newPet,now);
    const backupValid=backup.kind==='valid';
    if(saved.kind==='future'||backup.kind==='future') {
      issue={kind:'future'};
    } else {
      const divergent=backupValid&&saved.state&&saved.kind!=='new'&&backup.state.revision===saved.state.revision&&expected!==backupRaw;
      const newerBackup=backupValid&&(saved.kind==='new'||saved.kind==='invalid'||saved.kind==='legacy'||(saved.state&&backup.state.revision>saved.state.revision)||divergent);
      if(newerBackup) {
        state=backup.state;
        recoveredFromBackup=true;
        alternative=saved.kind==='new'?null:saved.state??null;
        backupOriginal=backupRaw;
        recoveryPending=true;
        archivePending=expected!==null;
        issue={kind:'repair',fromBackup:true,divergent:!!divergent};
      } else if(saved.kind==='invalid') {
        recoveryPending=true;
        archivePending=true;
        issue={kind:'repair',newGame:true};
      } else {
        state=saved.state;
        archivePending=saved.kind==='legacy'||saved.kind==='partial';
        if(saved.kind==='partial') {
          recoveryPending=true;
          issue={kind:'repair'};
        }
      }
    }
    revision=Math.max(state.revision,backupValid?backup.state.revision:0);
  } catch {
    issue={kind:'unavailable'};
  }
  if(lock.mode==='busy') issue={kind:'busy'};
  let closed=false;
  function check() {
    if (closed || ['busy','future','unavailable','conflict'].includes(issue?.kind)) return false;
    try {
      if(driver.getItem(SAVE_KEY)!==expected){issue={kind:'conflict'};return false;}
      return true;
    } catch {
      issue={kind:'write'};
      return false;
    }
  }
  function archiveRaw(value) {
    if(value===null)return;
    for(let i=0;;i++) {
      const key=RAW_BACKUP_KEY+(i?'.'+i:'');
      const old=driver.getItem(key);
      if(old===value)return;
      if(old===null){driver.setItem(key,value);return;}
    }
  }
  function archive() {
    if(archivePending)archiveRaw(original);
    if(backupOriginal!==null)archiveRaw(backupOriginal);
    archivePending=false;
    backupOriginal=null;
  }
  function save(current) {
    if(issue||recoveryPending||!check())return false;
    const proposed={...current,schemaVersion:SCHEMA_VERSION,revision:revision+1};
    const validated=normalize(proposed,fresh,newPet,now);
    if(validated.unsupported){issue={kind:'future'};return false;}
    if(validated.repaired){issue={kind:'state'};return false;}
    try {
      const raw=JSON.stringify(proposed);
      // Preserve exact legacy/corrupted input before any overwrite; keep newest
      // valid candidate independently so an older open client cannot erase it.
      archive();
      if(!check())return false;
      driver.setItem(BACKUP_KEY,raw);
      if(!check())return false;
      driver.setItem(SAVE_KEY,raw);
      expected=raw;
      revision=proposed.revision;
      current.schemaVersion=SCHEMA_VERSION;
      current.revision=revision;
      if(!check())return false;
      return true;
    } catch {
      issue={kind:'write'};
      return false;
    }
  }
  function recover(current) {
    if(issue?.kind!=='repair'||!recoveryPending||!check())return false;
    issue=null;
    recoveryPending=false;
    // Explicit recovery is permitted only after the original is preserved.
    const ok=save(current);
    if(!ok&&issue?.kind==='write')recoveryPending=true;
    return ok;
  }
  function retry(current) {
    if(issue?.kind!=='write')return false;
    if(recoveryPending){issue={kind:'repair',fromBackup:recoveredFromBackup};return recover(current);}
    issue=null;
    return save(current);
  }
  function close(){closed=true;lock.release?.();}
  // While awaiting an explicit repair choice, preserve both sources if
  // possible without altering the primary key. Quota failure leaves it intact.
  if(issue?.kind==='repair'&&check()){try{archive();}catch{}}
  return {
    state,alternative,mode:lock.mode,get issue(){return issue;},save,recover,retry,check,close,
    exportRaw:()=>original??'',
    exportProgress:current=>JSON.stringify(current,null,2)
  };
}
