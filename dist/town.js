// Additive, deterministic town state. NPC residents are NOT player-owned pets:
// their lifecycle does not feed into the player's care, quests, or coin rewards.
// Coordinates are persistent keys and independent of the renderer's world origin.
export const TILE_SPACING = 12;
export const TOWN_SCHEMA_VERSION = 1;
export const START_TOWN_RADIUS = 2;
export const MAX_TOWN_RADIUS = 4;
export const RESIDENCE_COST = 150;
const BASE_EXPAND_COST = 240;
const EXPAND_STEP_COST = 140;

const key = (x,z) => x + ':' + z;
const plotId = (x,z) => 'plot:' + key(x,z);
const reserved = new Map([
  [key(0,0),'player'], [key(1,0),'home2'], [key(0,-1),'park'],
  [key(-1,0),'shop'], [key(0,1),'vet'], [key(1,-1),'hotel'],
]);
const starterResidences = new Set([
  key(-2,-1), key(-2,1), key(-1,-2), key(1,2), key(2,-1), key(2,1),
]);
const residentFirst = ['Алиса','Миша','Лиза','Саша','Варя','Костя','Соня','Паша','Ника'];
const residentLast = ['Лучик','Зайчик','Листик','Синичка','Искорка','Росинка','Ветерок','Облачко','Цветочек'];
const petNames = ['Пончик','Кнопка','Плюша','Тучка','Печенька','Лаки','Снежок','Бублик','Мята','Рыжик','Пушок','Кекс'];
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = value => Number.isSafeInteger(value);
const name = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 64;
const wrap = (value,length) => ((value % length) + length) % length;

function residentAt(x,z) {
  const suffix = key(x,z);
  return {
    id:'resident:'+suffix,
    name:residentFirst[wrap(x+4,residentFirst.length)]+' '+residentLast[wrap(z+4,residentLast.length)],
    pet:{
      id:'pet:'+suffix,
      name:petNames[wrap(x*7+z*11,petNames.length)],
      species:wrap(x+Math.floor(z/2),2) === 0 ? 'cat' : 'dog',
    },
  };
}

function plotAt(x,z,initial = true) {
  const coordinate = key(x,z);
  const kind = reserved.get(coordinate) ??
    (initial && starterResidences.has(coordinate) ? 'residence' : 'vacant');
  const plot = {id:plotId(x,z),x,z,kind,level:kind==='vacant'?0:1};
  if(kind==='residence') plot.resident=residentAt(x,z);
  return plot;
}

function* coordinates(radius) {
  // Stable row-major coordinates; never use current plot-array position as ID.
  for(let z=-radius;z<=radius;z++)for(let x=-radius;x<=radius;x++)yield [x,z];
}

export function createTown() {
  return {
    version:TOWN_SCHEMA_VERSION,
    radius:START_TOWN_RADIUS,
    plots:Array.from(coordinates(START_TOWN_RADIUS),([x,z])=>plotAt(x,z)),
  };
}

function positiveLevel(value) {
  return integer(value) && value>=1;
}

function normalizeResident(input,x,z) {
  const fallback=residentAt(x,z);
  if(!record(input))return {resident:fallback,repaired:true};
  const sourcePet=record(input.pet)?input.pet:{};
  const resident={
    ...input,id:fallback.id,name:name(input.name)?input.name:fallback.name,
    pet:{
      ...sourcePet,
      id:fallback.pet.id,
      name:name(sourcePet.name)?sourcePet.name:fallback.pet.name,
      species:['cat','dog'].includes(sourcePet.species)?sourcePet.species:fallback.pet.species,
    },
  };
  const repaired=input.id!==resident.id || input.name!==resident.name || !record(input.pet) ||
    sourcePet.id!==resident.pet.id || sourcePet.name!==resident.pet.name ||
    sourcePet.species!==resident.pet.species;
  return {resident:repaired?resident:input,repaired};
}

// Save-store uses this before exposing a saved town. Missing town is the only
// ordinary legacy migration. Damage is returned as repaired, so the caller can
// preserve the original save and demand explicit recovery. A future version or
// district larger than this milestone is unsupported: it must never be replaced
// with the small current preview by automatic persistence.
export function normalizeTown(input) {
  if(input===undefined)return {town:createTown(),repaired:false,unsupported:false};
  const preview=()=>({town:createTown(),repaired:true,unsupported:false});
  const incompatible=()=>({...preview(),unsupported:true});
  if(!record(input))return preview();
  if(input.version!==undefined&&input.version!==TOWN_SCHEMA_VERSION)return incompatible();
  if(integer(input.radius)&&input.radius>MAX_TOWN_RADIUS)return incompatible();

  const sources=Array.isArray(input.plots)?input.plots:[];
  let repaired=!integer(input.radius)||input.radius<START_TOWN_RADIUS||!Array.isArray(input.plots);
  let radius=integer(input.radius)?Math.max(START_TOWN_RADIUS,input.radius):START_TOWN_RADIUS;
  const byCoordinate=new Map();
  // One pass, coordinate-indexed. Keep occupied progress when a duplicated
  // coordinate is damaged; save-store archives the raw alternate record.
  for(const p of sources){
    if(!record(p)||!integer(p.x)||!integer(p.z)){repaired=true;continue;}
    const edge=Math.max(Math.abs(p.x),Math.abs(p.z));
    if(edge>MAX_TOWN_RADIUS)return incompatible();
    if(edge>radius){radius=edge;repaired=true;}
    const coordinate=key(p.x,p.z);
    const previous=byCoordinate.get(coordinate);
    if(previous){
      repaired=true;
      if(previous.kind==='vacant'&&(p.kind==='residence'||record(p.resident)))byCoordinate.set(coordinate,p);
    }else byCoordinate.set(coordinate,p);
  }

  const plots=[];
  for(const [x,z] of coordinates(radius)){
    const p=byCoordinate.get(key(x,z));
    if(!p){plots.push(plotAt(x,z));repaired=true;continue;}
    const oldKind=p.kind;
    const kind=reserved.get(key(x,z)) ??
      (oldKind==='residence'||record(p.resident)?'residence':'vacant');
    const id=plotId(x,z);
    const level=kind==='vacant'?0:positiveLevel(p.level)?p.level:1;
    let plotChanged=p.id!==id||oldKind!==kind||p.level!==level;
    let next={...p,id,x,z,kind,level};
    if(kind==='residence'){
      const normalized=normalizeResident(p.resident,x,z);
      next.resident=normalized.resident;
      plotChanged ||= normalized.repaired;
    }else if('resident' in p){
      delete next.resident;
      plotChanged=true;
    }
    repaired ||= plotChanged;
    plots.push(plotChanged?next:p);
  }

  // Existing valid state is reused, preserving identity/order and unknown
  // metadata. A missing version alone is a harmless additive migration.
  const town=!repaired&&input.version===TOWN_SCHEMA_VERSION
    ? input : {...input,version:TOWN_SCHEMA_VERSION,radius,plots};
  return {town,repaired,unsupported:false};
}

export function ensureTown(state) {
  if(!record(state))return null;
  const normalized=normalizeTown(state.town);
  // A read-only preview is safe for unsupported data, but do not replace it.
  if(!normalized.unsupported&&state.town!==normalized.town)state.town=normalized.town;
  return normalized.town;
}

export function expansionCost(radius) {
  if(!integer(radius)||radius<START_TOWN_RADIUS||radius>=MAX_TOWN_RADIUS)return null;
  return BASE_EXPAND_COST+(radius-START_TOWN_RADIUS)*EXPAND_STEP_COST;
}
const fail = (reason,cost) => cost===undefined?{ok:false,reason}:{ok:false,reason,cost};
const validWallet = state => record(state) && typeof state.coins==='number' &&
  Number.isFinite(state.coins) && state.coins>=0 && state.coins<=Number.MAX_SAFE_INTEGER;
function mutableTown(state) {
  if(!validWallet(state))return null;
  const normalized=normalizeTown(state.town);
  return normalized.repaired||normalized.unsupported?null:normalized.town;
}

// Both paid operations validate first, then replace only town and debit once.
// Failed operations neither mint coins nor make a partially paid change.
export function buildResidence(state,id) {
  const town=mutableTown(state);
  if(!town)return fail('invalid-state');
  if(typeof id!=='string')return fail('invalid-plot');
  const index=town.plots.findIndex(plot=>plot.id===id);
  if(index<0)return fail('invalid-plot');
  const lot=town.plots[index];
  if(lot.kind!=='vacant')return fail('occupied');
  if(state.coins<RESIDENCE_COST)return fail('insufficient-coins',RESIDENCE_COST);
  const plot={...lot,kind:'residence',level:1,resident:residentAt(lot.x,lot.z)};
  const plots=town.plots.slice();
  plots[index]=plot;
  state.town={...town,plots};
  state.coins-=RESIDENCE_COST;
  return {ok:true,cost:RESIDENCE_COST,plot};
}

export function expandTown(state) {
  const town=mutableTown(state);
  if(!town)return fail('invalid-state');
  const cost=expansionCost(town.radius);
  if(cost===null)return fail('max-radius');
  if(state.coins<cost)return fail('insufficient-coins',cost);
  const radius=town.radius+1;
  const plots=town.plots.slice();
  // Only generate the perimeter; old coordinates/data are never regenerated.
  // O(radius) new tiles + O(existing plots) immutable snapshot copy.
  for(let x=-radius;x<=radius;x++){
    plots.push(plotAt(x,-radius,false),plotAt(x,radius,false));
  }
  for(let z=-radius+1;z<radius;z++){
    plots.push(plotAt(-radius,z,false),plotAt(radius,z,false));
  }
  state.town={...town,radius,plots};
  state.coins-=cost;
  return {ok:true,cost,radius};
}

export function townStats(state) {
  const town=ensureTown(state);
  if(!town)return null;
  let residences=0,vacant=0,residents=0,pets=0;
  for(const plot of town.plots){
    if(plot.kind==='vacant')vacant++;
    if(plot.kind==='residence'){
      residences++;
      if(plot.resident){residents++;if(plot.resident.pet)pets++;}
    }
  }
  const expandCost=expansionCost(town.radius);
  return {
    radius:town.radius,plots:town.plots.length,residences,residents,pets,vacant,
    capacity:residences+vacant,maxRadius:MAX_TOWN_RADIUS,buildCost:RESIDENCE_COST,
    expandCost,canExpand:expandCost!==null,
  };
}
