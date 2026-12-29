import {zonePlan,zoneDemand,revision,employment} from './planning.js?v=080';
import {sites,position,siteDoor,frontage,roadProposal,network,distance,normalizeBaseRoadCuts,nearest,baseStreets,custom} from './streets.js?v=080';
// Additive, deterministic town state. NPC residents are NOT player-owned pets:
// their lifecycle does not feed into the player's care, quests, or coin rewards.
// Coordinates are persistent keys and independent of the renderer's world origin.
export const TILE_SPACING = 12;
export const TOWN_SCHEMA_VERSION = 1;
export const START_TOWN_RADIUS = 2;
export const MAX_TOWN_RADIUS = 12;
export const RESIDENCE_COST = 150;
const BASE_EXPAND_COST = 240;
const EXPAND_STEP_COST = 140;

const key = (x,z) => x + ':' + z;
const plotId = (x,z) => 'plot:' + key(x,z);
const reserved = new Map([
  [key(0,0),'player'], [key(1,0),'home2'], [key(0,-1),'park'],
  [key(-1,0),'shop'], [key(0,1),'vet'], [key(1,-1),'hotel'],
]);
// Stable logical identities for the six playable destinations. Their physical
// sites can move, but deleting one would remove a player/service game loop.
const essentialKinds=new Set(reserved.values());
const upgradeableCore=new Set(['shop','vet','hotel','park']);
export const isEssentialLot=p=>essentialKinds.has(p?.kind);
export const removedLots=t=>[...(t?.plots||[]),...(t?.frontages||[])].filter(p=>p.removed===true);
const worldPoint=p=>record(p)&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&Math.abs(p.x)<=1e6&&Math.abs(p.z)<=1e6;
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

  if(!validDistrict(input))return incompatible();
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
      (oldKind==='residence'||record(p.resident)?'residence':Object.hasOwn(projects,oldKind)?oldKind:'vacant');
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
  for(const plot of sites(town)){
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

// Additional sites have their own codes so they never replace downtown landmarks.
export const projects={
 residence:['Жилой дом','house',150,'Новая семья с питомцем'],
 avenue:['Дорога','map',45,'Связывает две улицы и ускоряет обслуживание соседей'],
 garden:['Сквер','park',90,'Место для прогулок и встреч'],
 clinic:['Ветклиника','vet',185,'Осмотры и лечение'],
 inn:['Зоогостиница','hotel',160,'Передержка на время поездки'],
 market:['Зоомагазин','shop',125,'Корм и игрушки'],
 nursery:['Питомник','paw',140,'Знакомство и социализация'],
 hall:['Ратуша','tasks',210,'Дополнительная премия за заявки']
};
export function develop(s,id,kind){
 if(kind==='residence')return buildResidence(s,id);
 const town=mutableTown(s),lot=town?.plots.find(p=>p.id===id);
 if(!lot||lot.kind!=='vacant'||!Object.hasOwn(projects,kind))return fail('invalid-plot');
 const cost=projects[kind][2];
 if(s.coins<cost)return fail('insufficient-coins',cost);
 Object.assign(lot,{kind,level:1});s.town=town;s.coins-=cost;
 return {ok:true,cost};
}
export function upgradeLot(s,id){
 const t=mutableTown(s),lot=t&&sites(t).find(p=>p.id===id);
 if(!lot||(!Object.hasOwn(projects,lot.kind)&&!upgradeableCore.has(lot.kind)))return fail('invalid-plot');
 const cost=60*lot.level;
 if(s.coins<cost)return fail('insufficient-coins',cost);
 lot.level++;s.coins-=cost;return {ok:true,cost};
}
export function relocate(s,from,to){
 const town=mutableTown(s),a=town?.plots.find(p=>p.id===from),b=town?.plots.find(p=>p.id===to);
 if(!a||a.removed||!Object.hasOwn(projects,a.kind)||b?.kind!=='vacant'||b.removed)return fail('invalid-plot');
 const {x,z,id}=b;
 const moved={...a,x,z,id};
 if(a.resident){
  const ids=residentAt(x,z);
  moved.resident={...a.resident,id:ids.id,pet:{...a.resident.pet,id:ids.pet.id}};
 }
 town.plots=town.plots.map(p=>p===a?plotAt(a.x,a.z,false):p===b?moved:p);
 return {ok:true,cost:0};
}
// Explicit demolition archives the entire purchased building/family. It
// removes geometry/jobs/traffic from active sites without reusing its ID or
// destroying the resident. The player can restore a site without a refund loop.
export function destroyLot(s,id){
 const t=mutableTown(s);if(!t)return fail('invalid-state');
 if(t.delivery)return fail('active-delivery');
 const p=sites(t).find(q=>q.id===id);
 if(!p||['vacant','avenue'].includes(p.kind))return fail('invalid-plot');
 if(isEssentialLot(p))return fail('essential-lot');
 p.removed=true;s.town=t;
 return {ok:true,cost:0};
}
function applySite(t,p,site){
 if(t.plots.includes(p)){
  // x,z,id remain the original integer address and resident identity.
  Object.assign(p,{wx:site.x,wz:site.z,door:{...site.door},angle:site.angle});
 }else{
  // Frontage ID is a persistent purchased address even when it moves.
  Object.assign(p,{x:site.x,z:site.z,door:{...site.door},angle:site.angle});
 }
}
export function restoreLot(s,id,point){
 const t=mutableTown(s);if(!t)return fail('invalid-state');
 if(t.delivery)return fail('active-delivery');
 const p=removedLots(t).find(q=>q.id===id);
 if(!p||isEssentialLot(p)||['vacant','avenue'].includes(p.kind))return fail('invalid-plot');
 if(point!==undefined){
  const plan=frontage(t,p.kind,point,p.id);
  if(plan.error||!worldPoint(plan.site)||!worldPoint(plan.site.door))return fail('invalid-plot');
  applySite(t,p,plan.site);
 }else{
  const at=position(p),door=siteDoor(p,t);
  // Preserve the exact old physical address; do not unexpectedly snap to a
  // different street. If it is blocked, let the player choose a new address.
  const occupied=sites(t).concat(t.zones||[]).filter(q=>!['vacant','avenue'].includes(q.kind));
  const street=nearest(at,baseStreets(t).concat(custom(t)));
  if(!worldPoint(at)||!worldPoint(door)||!network(t).locate(door,{snapTolerance:.01})||!street||street.d<4.96||
    occupied.some(q=>q.id!==p.id&&distance(position(q),at)<8.6))return fail('invalid-plot');
 }
 delete p.removed;s.town=t;
 return {ok:true,cost:0};
}

const errands=[
 ['clinic','Пора на осмотр','Провести осмотр'],
 ['market','Заканчивается корм','Подобрать корм'],
 ['garden','Хочется побегать на свежем воздухе','Выгулять'],
 ['inn','Уезжаю на выходные','Заселить'],
 ['nursery','Питомцу нужны друзья','Познакомить']
];
export function requestFor(town,p,now){
 const cycle=Number.isSafeInteger(p.visits)?p.visits:0;
 const [kind,text,verb]=errands[wrap(Math.round(p.x*3+p.z)+cycle,errands.length)];
 const types=[kind,({clinic:'vet',market:'shop',garden:'park',inn:'hotel'})[kind]];
 let best=0,road=0,hall=0;
 for(const site of sites(town)){
  const a=position(site),b=position(p),d=Math.round(Math.hypot(a.x-b.x,a.z-b.z)/12);
  if(types.includes(site.kind))best=Math.max(best,site.level*4+Math.max(0,5-d));
  if(site.kind==='avenue'&&d<=1)road+=site.level;
  if(site.kind==='hall')hall+=site.level;
 }
 const wait=Math.max(0,(p.nextVisit||0)-now);
 return {kind,text,verb,wait,reward:12+best+2*p.level+hall,available:best>0,
  interval:Math.max(30000,120000-15000*road)};
}
export function serve(s,id,now){
 const town=mutableTown(s),p=town&&sites(town).find(p=>p.id===id);
 if(!p?.resident||!Number.isFinite(now))return null;
 const job=requestFor(town,p,now);
 if(!job.available||job.wait)return null;
 p.nextVisit=now+job.interval;p.visits=(p.visits||0)+1;
 return job;
}
const goals=[['care','Позаботься о питомце',2],['service','Помоги соседям',2],['blocks','Набери очки в блоках',60],['ball','Верни мяч вместе с питомцем',1],['pairs','Найди пары',4],['train','Потренируй питомца',1]];
export function mission(s){
 const m=s.town.mission??={index:0,progress:0};
 const level=1+Math.floor(m.index/3);
 const [key,title,count]=goals[m.index%goals.length];
 return {level,key,title,target:count*(1+Math.floor((level-1)/2)),reward:45+level*15,...m};
}
export function recordGoal(s,key,n=1){
 const goal=mission(s);
 if(key===goal.key&&n>0)s.town.mission.progress=Math.min(goal.target,goal.progress+n);
}
export function claimGoal(s){
 const goal=mission(s);
 if(goal.progress<goal.target)return 0;
 s.town.mission={index:goal.index+1,progress:0};
 return goal.reward;
}

// A street follows the existing grid. Never cut through downtown or a home.
export function streetPlan(town,start,end){
 const byId=new Map(town.plots.map(p=>[p.id,p]));
 const a=byId.get(start),b=byId.get(end);
 if(!a||!b)return null;
 const line=[];
 let x=a.x,z=a.z;
 for(;;){
  const p=byId.get(plotId(x,z));
  if(!p||!['vacant','avenue'].includes(p.kind))return null;
  line.push(p);
  if(x===b.x&&z===b.z)break;
  if(x!==b.x)x+=Math.sign(b.x-x);else z+=Math.sign(b.z-z);
 }
 const lots=line.filter(p=>p.kind==='vacant');
 return {line,lots,cost:projects.avenue[2]*lots.length};
}
export function pave(s,start,end){
 const town=mutableTown(s),plan=town&&streetPlan(town,start,end);
 if(!plan?.lots.length)return fail('invalid-route');
 if(s.coins<plan.cost)return fail('insufficient-coins',plan.cost);
 for(const p of plan.lots)Object.assign(p,{kind:'avenue',level:1});
 s.coins-=plan.cost;return {ok:true,cost:plan.cost};
}

// Accrue at the old rate before changing land use. Only complete minutes pay.
export function budget(town,now){
 const work=employment(town);
 let income=work.jobs.size,maintenance=0;
 for(const p of sites(town)){
  if(p.kind==='residence')income+=2*p.level;
  else if(p.kind==='market'||p.kind==='inn')income+=3*p.level;
  else if(Object.hasOwn(projects,p.kind))maintenance+=p.level;
 }
 maintenance+=Math.ceil((town.roads||[]).reduce((n,r)=>n+r.length,0)/45);
 const net=Math.max(0,income-maintenance);
 const last=Number.isSafeInteger(town.accountedAt)?town.accountedAt:now;
 const minutes=Math.floor(Math.max(0,now-last)/60000);
 const bank=Number.isSafeInteger(town.bank)&&town.bank>0?town.bank:0;
 town.bank=bank+Math.min(60,minutes)*net;
 town.accountedAt=last+minutes*60000;
 return {income,maintenance,net,bank:town.bank,work};
}

function validDistrict(t){
 const within=p=>record(p)&&Number.isFinite(p.x)&&Number.isFinite(p.z);
 // Optional edits on old integer plot records. Never coerce malformed
 // coordinates or a removed essential site to a new default city.
 for(const p of Array.isArray(t.plots)?t.plots:[]){
  if(!record(p))continue;
  if('removed' in p&&(typeof p.removed!=='boolean'||p.removed&&
    (essentialKinds.has(p.kind)||reserved.has(key(p.x,p.z))||['vacant','avenue'].includes(p.kind))))return false;
  if('wx' in p||'wz' in p||'door' in p){
   if(!worldPoint({x:p.wx,z:p.wz})||!worldPoint(p.door)||!Number.isFinite(p.angle))return false;
  }
 }
 if(t.baseRoadCuts!==undefined&&(!Array.isArray(t.baseRoadCuts)||t.baseRoadCuts.length>40000||normalizeBaseRoadCuts(t.baseRoadCuts)===null))return false;
 if(t.zones!==undefined&&(!Array.isArray(t.zones)||!t.zones.every(p=>within(p)&&within(p.door)&&Number.isFinite(p.angle)&&
    ['residence','market'].includes(p.kind)&&Number.isSafeInteger(p.since)&&(p.wait===undefined||name(p.wait))&&[0,1,2].includes(p.phase))))return false;
 if(t.gridRadius!==undefined&&(!integer(t.gridRadius)||t.gridRadius<2||t.gridRadius>t.radius))return false;
 if(t.roads!==undefined&&(!Array.isArray(t.roads)||!t.roads.every(r=>record(r)&&Array.isArray(r.path)&&r.path.length>=2&&r.path.every((p,i)=>within(p)&&(!i||p.x!==r.path[i-1].x||p.z!==r.path[i-1].z))&&Number.isFinite(r.length)&&r.length>0)))return false;
 if(t.completedTrips!==undefined&&(!integer(t.completedTrips)||t.completedTrips<0))return false;
 if(t.delivery!==undefined){
  const j=t.delivery;
  if(!record(j)||![j.pet,j.title,j.vehicle,j.homeId,j.source].every(name)||
    ![j.start,j.finish,j.length,j.seconds].every(Number.isFinite)||j.finish<=j.start||
    !positiveLevel(j.reward)||j.reward>50||!Array.isArray(j.path)||j.path.length<2||!j.path.every(within))return false;
 }
 const seen=new Set();
 if(t.frontages!==undefined){
  if(!Array.isArray(t.frontages))return false;
  for(const p of t.frontages){
   if(!within(p)||!within(p.door)||!Number.isFinite(p.angle)||!positiveLevel(p.level)||!Object.hasOwn(projects,p.kind)||p.kind==='avenue'||!/^site-\d+$/.test(p.id)||seen.has(p.id)||('removed' in p&&typeof p.removed!=='boolean'))return false;
   if(p.kind==='residence'&&(!name(p.resident?.name)||!name(p.resident?.pet?.name)||!['cat','dog'].includes(p.resident.pet.species)))return false;
   seen.add(p.id);
  }
 }
 return true;
}
export function design(town,tool){
 if(!tool||typeof tool!=='object')return {error:'Выбери действие'};
 if(tool.kind==='edit')return revision(town,tool.part,tool.redraw?tool.points:null,tool.curved);
 if(tool.kind==='housing'||tool.kind==='shops')return zonePlan(town,tool.kind==='housing'?'residence':'market',tool.point);
 if(tool.kind==='avenue')return roadProposal(town,tool.points||[],tool.curved);
 const old=tool.move&&sites(town).find(p=>p.id===tool.move);
 if(tool.move){
  if(!old||old.kind!==tool.kind||['vacant','avenue'].includes(old.kind))return {error:'Объект не найден'};
  if(town.delivery)return {error:'Дождись завершения выезда'};
 }else if(!Object.hasOwn(projects,tool.kind))return {error:'Выбери здание'};
 if(!worldPoint(tool.point))return {error:'Коснись земли рядом с дорогой'};
 const result=frontage(town,tool.kind,tool.point,tool.move);
 if(result.site&&(!worldPoint(result.site)||!worldPoint(result.site.door)||!Number.isFinite(result.site.angle)))return {error:'Выбери допустимый адрес'};
 return {...result,cost:tool.move?0:projects[tool.kind][2]};
}
export function construct(s,tool,now=Date.now()){
 const t=mutableTown(s);
 if(!t)return fail('invalid-state');
 if(tool?.move&&t.delivery)return fail('active-delivery');
 const plan=design(t,tool);
 if(plan.error)return fail('invalid-plot');
 if(s.coins<plan.cost)return fail('insufficient-coins',plan.cost);
 if(plan.roads){
  // Road section edits carry both mutable polylines and the deletions on
  // canonical roads; applying only one would silently resurrect streets.
  t.roads=plan.roads;
  if(plan.baseRoadCuts!==undefined)t.baseRoadCuts=plan.baseRoadCuts;
 }else if(plan.lots){
  (t.zones??=[]).push(...plan.lots.map((p,i)=>({...p,phase:0,since:now+i*4000})));
  grow(t,now);
 }else if(plan.path){
  (t.roads??=[]).push({path:plan.path.map(({x,z})=>({x,z})),length:plan.length});
 }else{
  const old=tool.move&&sites(t).find(p=>p.id===tool.move);
  if(old){
   applySite(t,old,plan.site);
  }else{
   const list=t.frontages??=[];
   list.push(newSite(t,plan.site));
  }
 }
 s.coins-=plan.cost;s.town=t;
 return {ok:true,cost:plan.cost};
}

const calls=[
 ['clinic','vet','Осмотр на дому','Ветврач'],
 ['market','shop','Доставка корма','Зоокурьер'],
 ['garden','park','На прогулку','Зоотакси'],
 ['inn','hotel','Встреча после поездки','Зоотакси']
];
export function dispatchOptions(t){
 const route=network(t).route,all=sites(t),homes=all.filter(p=>p.resident);
 const turn=t.completedTrips||0,options=[];
 for(let i=0;i<homes.length&&options.length<3;i++){
  const home=homes[(turn+i)%homes.length];
  const [kind,central,title,vehicle]=calls[(turn+i)%calls.length];
  const trip=route(home,all.filter(p=>p.kind===kind||p.kind===central));
  if(!trip||trip.length<.1)continue;
  const seconds=Math.max(4,Math.ceil(trip.length/5));
  options.push({homeId:home.id,pet:home.resident.pet.name,title,vehicle,seconds,source:trip.destination.kind,
   path:trip.path.reverse(),length:trip.length,reward:20+Math.min(16,trip.destination.level*4)+Math.max(0,14-seconds)});
 }
 return options;
}
export function startTrip(t,id,now){
 if(t.delivery||!Number.isFinite(now))return false;
 const option=dispatchOptions(t).find(j=>j.homeId===id);
 if(!option)return false;
 t.delivery={...option,start:now,finish:now+option.seconds*1000};return true;
}
export function finishTrip(t,now){
 const job=t.delivery;
 if(!job||!Number.isFinite(now)||now<job.finish)return null;
 delete t.delivery;t.completedTrips=(t.completedTrips||0)+1;
 const home=sites(t).find(p=>p.id===job.homeId);
 if(home)home.helped=(home.helped||0)+1;
 return job;
}

function newSite(t,site,old){
 const list=t.frontages??=[];
 let serial=list.length+1;
 while(list.some(p=>p.id==='site-'+serial))serial++;
 const p={level:1,...old,...site,id:old?.door?old.id:'site-'+serial};
 if(!old&&p.kind==='residence'){
  const r=residentAt(serial,serial*5);
  r.id='family-'+serial;r.pet.id='friend-'+serial;p.resident=r;
 }
 return p;
}

// Advance reserved addresses in order. A stalled development keeps its
// building frame but can't complete until the missing connection returns.
export function grow(t,now){
 if(!t.zones?.length||!Number.isSafeInteger(now))return [];
 const check=zoneDemand(t),events=[],pending=[];
 for(const p of t.zones){
  const reason=check(p);
  if(reason){
   if(reason!==p.wait){
    p.wait=reason;events.push(reason);
   }
   pending.push(p);continue;
  }
  if(p.wait){delete p.wait;p.since=now-(p.phase===2?12000:p.phase===1?4000:0);events.push('Стройка возобновлена')}
  const age=now-p.since;
  const phase=age>=12000?2:age>=4000?1:0;
  if(age>=22000){
   const {since,phase,...site}=p;
   const built=newSite(t,site);
   t.frontages.push(built);
   events.push(built.resident?'Новосёлы · '+built.resident.name+' и '+built.resident.pet.name:'Открылся зоомагазин · 4 рабочих места');
  }else{
   if(phase>p.phase){p.phase=phase;events.push(phase===1?'Начата закладка фундамента':'Возводятся этажи')}
   pending.push(p);
  }
 }
 if(events.length)t.zones=pending;
 return events;
}
