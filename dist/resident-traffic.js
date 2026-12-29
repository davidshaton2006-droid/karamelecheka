// Runtime-only resident journeys. Centerline position is the authority; view
// rebuilds replace routes, not positions or clocks. No save/economy mutation.
import {network,sites,baseStreets,custom,nearest,distance} from './streets.js?v=070';
import {employment} from './planning.js?v=070';
import {requestFor} from './town.js?v=070';
const EPS=1e-4, STEP=.1;
const labels={home:'Дома','to-work':'Едет на работу',working:'На работе','to-errand':'Едет по делам',errand:'По делам','to-home':'Едет домой',stranded:'Нет доступного пути'};
const movingPhase=p=>['to-work','to-errand','to-home'].includes(p);
const angle=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z);
const pos=p=>({x:p.x,z:p.z});
const finite=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z);
const length=path=>path.slice(1).reduce((n,p,i)=>n+distance(path[i],p),0);
const seed=id=>[...String(id)].reduce((n,c)=>(n*31+c.charCodeAt(0))%997,0);
// Base-road cuts and stable-ID relocation are first-class topology edits.
const signature=t=>JSON.stringify([t.radius,t.gridRadius,t.baseRoadCuts||[],(t.roads||[]).map(r=>r.path),sites(t).map(p=>[p.id,p.kind,p.x,p.z,p.wx,p.wz,p.door,p.angle,p.level,p.resident?.id])]);
const alias={clinic:'vet',market:'shop',garden:'park',inn:'hotel'};

// Before the native virtual-start API is available, split the containing
// segment at a temporary entrance. This is also a safe legacy test fallback.
function fromPoint(rt,at,places){
 if(!finite(at)||!places.length)return null;
 if(rt.graph.routeFrom)return rt.graph.routeFrom(at,places,{snapTolerance:EPS});
 const hit=nearest(at,baseStreets(rt.town).concat(custom(rt.town)));
 if(!hit||hit.d>EPS)return null;
 const origin={id:'traffic-virtual-origin',x:hit.q.x,z:hit.q.z,door:hit.q,kind:'vacant'};
 const graph=rt.graphFactory({...rt.town,frontages:[...(rt.town.frontages||[]),origin]});
 return graph.route(origin,places);
}
function site(rt,id){return rt.siteById.get(id)}
function homePoint(rt,home){const r=rt.graph.route(home,[home]);return r?.path?.[0]||null}
function goalName(p){return p?.name||({shop:'Магазин',vet:'Клиника',hotel:'Гостиница',park:'Парк',market:'Магазин',clinic:'Клиника',garden:'Сквер',inn:'Гостиница',nursery:'Питомник',hall:'Мэрия',residence:'Дом'})[p?.kind]||'Дом'}
function newCar(rt,home){
 const p=homePoint(rt,home),id=home.resident.id;
 return {id,homeId:home.id,goalId:home.id,goal:goalName(home),phase:'home',at:p?{...pos(p),angle:0}:null,path:[],segment:0,progress:0,length:0,speed:0,dwell:2+seed(id)%11,serial:0,deferred:null};
}
function park(car,phase){
 car.phase=phase;car.speed=0;car.dwell=phase==='working'?18:phase==='errand'?8:10;
 if(phase==='home')car.serial++;
}
function reached(car){park(car,car.phase==='to-work'?'working':car.phase==='to-errand'?'errand':'home')}
function setLeg(car,route,goal,phase){
 if(!route?.path?.length||!finite(car.at)||distance(car.at,route.path[0])>EPS)return false;
 const path=[pos(car.at),...route.path.slice(1).map(pos)].filter((p,i,a)=>!i||distance(p,a[i-1])>EPS);
 if(path.length>1&&Math.cos(angle(path[0],path[1])-car.at.angle)<0)car.speed=0;
 car.goalId=goal.id;car.goal=goalName(goal);car.path=Object.freeze(path.map(p=>Object.freeze(p)));car.segment=0;car.progress=0;car.length=length(path);car.phase=phase;
 if(path.length<2){reached(car);return true}
 return true;
}
function startLeg(rt,car,goal,phase,route=null){
 if(!goal||!car.at)return false;
 return setLeg(car,route||fromPoint(rt,car.at,[goal]),goal,phase);
}
function strand(car,goal,phase){
 if(goal){car.goalId=goal.id;car.goal=goalName(goal)}
 car.deferred={id:car.goalId,phase};car.phase='stranded';car.speed=0;car.path=[];car.segment=0;
}
function replan(rt,car){
 const desired=car.deferred||{id:car.goalId,phase:car.phase},goal=site(rt,desired.id),home=site(rt,car.homeId);
 if(goal&&movingPhase(desired.phase)){
  const route=fromPoint(rt,car.at,[goal]);
  if(route){
   // Keep a valid equal-cost leg on unrelated edits; only switch when a
   // shorter route, changed entrance, or invalid remaining road requires it.
   const remaining=car.at&&car.path.length?[pos(car.at),...car.path.slice(car.segment+1)]:[];
   if(!car.deferred&&movingPhase(car.phase)&&remaining.length>1&&rt.graph.isPathValid?.(remaining)&&
      distance(remaining.at(-1),route.path.at(-1))<=EPS&&route.length>=length(remaining)-.01)return;
   if(startLeg(rt,car,goal,desired.phase,route)){car.deferred=null;return}
  }
 }
 // A disconnected destination need not strand a car if it can turn around
 // on the surviving graph. Keep the original intent for the next edit.
 if(home&&goal?.id!==home.id&&startLeg(rt,car,home,'to-home')){car.deferred=desired;return}
 if(!goal&&home&&startLeg(rt,car,home,'to-home')){car.deferred=null;return}
 strand(car,goal,desired.phase);
}
function nextLeg(rt,car){
 const home=site(rt,car.homeId);if(!home)return;
 if(!car.at){const p=homePoint(rt,home);if(!p)return;car.at={...pos(p),angle:0}}
 if(car.phase==='working'||car.phase==='errand'){
  if(!startLeg(rt,car,home,'to-home'))strand(car,home,'to-home');
  return;
 }
 if(car.deferred){
  const goal=site(rt,car.deferred.id),phase=car.deferred.phase;
  if(goal&&movingPhase(phase)&&startLeg(rt,car,goal,phase)){car.deferred=null;return}
  car.deferred=null;
 }
 const job=rt.jobs.get(home.id),work=job?.destination;
 const req=requestFor(rt.town,home,Math.round(rt.time*1000)),errands=[req.kind,alias[req.kind]].filter(Boolean);
 const places=rt.all.filter(p=>errands.includes(p.kind)&&p.id!==home.id);
 if(work&&car.serial%2===0&&startLeg(rt,car,work,'to-work'))return;
 const route=fromPoint(rt,car.at,places);
 if(route&&startLeg(rt,car,route.destination,'to-errand',route))return;
 if(work&&startLeg(rt,car,work,'to-work'))return;
 car.phase='home';car.goalId=home.id;car.goal=goalName(home);car.dwell=8;
}
export function createResidentTraffic(town,{maxVehicles=20,graphFactory=network,speedLimit=3.6,safeGap=2}={}){
 const rt={cars:new Map(),time:0,town:null,graph:null,key:null,maxVehicles:Math.max(0,Math.floor(maxVehicles)),graphFactory,speedLimit,safeGap};
 syncResidentTraffic(rt,town);return rt;
}
export function syncResidentTraffic(rt,town){
 const key=signature(town),changed=key!==rt.key;rt.town=town;
 rt.all=sites(town);rt.siteById=new Map(rt.all.map(p=>[p.id,p]));
 if(changed||!rt.graph){rt.graph=rt.graphFactory(town);rt.jobs=employment(town,rt.graph.route).jobs;rt.key=key}
 const homes=rt.all.filter(p=>p.resident?.id).reverse(),byResident=new Map(homes.map(p=>[p.resident.id,p]));
 for(const [id,car] of rt.cars){const home=byResident.get(id);if(!home){rt.cars.delete(id);continue}car.homeId=home.id;
  if(changed){if(movingPhase(car.phase)||car.phase==='stranded')replan(rt,car);else if(car.phase==='home'){const entrance=homePoint(rt,home);car.goalId=home.id;car.goal=goalName(home);if(car.at&&(!entrance||distance(car.at,entrance)>EPS)){if(!startLeg(rt,car,home,'to-home'))strand(car,home,'to-home')}else if(!car.at&&entrance)car.at={...pos(entrance),angle:0}}else if(['working','errand'].includes(car.phase)&&!site(rt,car.goalId)){if(!startLeg(rt,car,home,'to-home'))strand(car,home,'to-home')}}
 }
 for(const home of homes){if(rt.cars.size>=rt.maxVehicles)break;if(!rt.cars.has(home.resident.id))rt.cars.set(home.resident.id,newCar(rt,home))}
 return residentTrafficSnapshot(rt);
}
function course(car){
 if(!movingPhase(car.phase)||!car.at||car.segment>=car.path.length-1)return null;
 const to=car.path[car.segment+1],d=distance(car.at,to);if(d<EPS)return null;
 return {x:(to.x-car.at.x)/d,z:(to.z-car.at.z)/d,d,to};
}
function leaderCap(rt,car,dir,records){
 let cap=Infinity;
 for(const [other,od] of records){
  if(other===car||!od||!other.at)continue;
  if(dir.x*od.x+dir.z*od.z<.995)continue; // opposite lanes are independent
  const dx=other.at.x-car.at.x,dz=other.at.z-car.at.z,ahead=dx*dir.x+dz*dir.z,lateral=Math.abs(dx*dir.z-dz*dir.x);
  if(lateral>.18||ahead< -EPS)continue;
  if(Math.abs(ahead)<=EPS&&String(other.id)>String(car.id))continue; // deterministic departure order
  cap=Math.min(cap,Math.max(0,ahead-rt.safeGap));
 }
 return cap;
}
function stepOnce(rt,dt){
 const cars=[...rt.cars.values()];rt.time+=dt;
 for(const c of cars){
  if(c.phase==='stranded')continue;
  if(!movingPhase(c.phase)){c.dwell=Math.max(0,c.dwell-dt);if(c.dwell<=EPS)nextLeg(rt,c)}
 }
 const records=cars.map(c=>[c,course(c)]),moves=records.map(([c,d])=>{
  if(!d)return [c,d,0,0];
  const speed=Math.min(rt.speedLimit,c.speed+2.4*dt),amount=Math.min(d.d,speed*dt,leaderCap(rt,c,d,records));
  return [c,d,amount,Math.min(speed,amount/dt)];
 });
 for(const [c,d,amount,speed] of moves){
  if(!d){if(movingPhase(c.phase)&&c.segment>=c.path.length-1)reached(c);continue}
  c.speed=speed;if(amount<=0)continue;
  c.at={x:c.at.x+d.x*amount,z:c.at.z+d.z*amount,angle:Math.atan2(d.x,d.z)};
  c.progress+=amount;
  if(d.d-amount<=EPS){c.at={...pos(d.to),angle:c.at.angle};c.segment++;if(c.segment>=c.path.length-1)reached(c)}
 }
}
export function stepResidentTraffic(rt,dtSeconds){
 if(Number.isFinite(dtSeconds)&&dtSeconds>0){let remaining=Math.min(dtSeconds,120);while(remaining>1e-8){const dt=Math.min(STEP,remaining);stepOnce(rt,dt);remaining-=dt}}
 return residentTrafficSnapshot(rt);
}
export function residentTrafficSnapshot(rt){
 return [...rt.cars.values()].map(c=>({id:c.id,homeId:c.homeId,goalId:c.goalId,destinationId:c.goalId,destination:c.goalId,goal:c.goal,phase:c.phase,label:labels[c.phase],moving:movingPhase(c.phase)&&c.speed>0,parked:!movingPhase(c.phase)&&c.phase!=='stranded',back:c.phase==='to-home',at:c.at?{...c.at}:null,path:c.path,dwell:c.dwell,progress:c.progress,length:c.length,speed:c.speed,intendedGoalId:c.deferred?.id??c.goalId}));
}
