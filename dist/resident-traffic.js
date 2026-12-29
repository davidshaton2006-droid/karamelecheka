// Runtime-only resident journeys. Centerline position is the authority; view
// rebuilds replace routes, not positions or clocks. No save/economy mutation.
import {network,sites,baseStreets,custom,nearest,distance} from './streets.js?v=080';
import {employment} from './planning.js?v=080';
import {requestFor} from './town.js?v=080';
const EPS=1e-4, STEP=.1, STOP=2.25, CLEAR=2.65, APPROACH=6, GREEN=7, ALL_RED=1.5;
const labels={home:'Дома','to-work':'Едет на работу',working:'На работе','to-errand':'Едет по делам',errand:'По делам','to-home':'Едет домой',stranded:'Нет доступного пути'};
const movingPhase=p=>['to-work','to-errand','to-home'].includes(p);
const angle=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z);
const keyPoint=p=>Math.round(p.x*10000)+','+Math.round(p.z*10000);
const heading=d=>Math.abs(d.z)>=Math.abs(d.x)?'ns':'ew';
const waitLabels={parking:'Ожидает место у здания',signal:'Ждёт зелёный сигнал',junction:'Пропускает транспорт',following:'Стоит в очереди'};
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
 const occupied=p&&[...rt.cars.values()].some(car=>car.at&&distance(car.at,p)<rt.safeGap);
 const car={id,homeId:home.id,goalId:home.id,goal:goalName(home),phase:'home',at:p&&!occupied?{...pos(p),angle:0}:null,path:[],segment:0,progress:0,length:0,speed:0,dwell:2+seed(id)%11,serial:0,deferred:null,waitingReason:null,signalId:null,waitSince:null};
 // If a resident shares the exact driveway, seed a distinct on-road queue
 // only at creation, never by relocating an existing visible vehicle.
 if(occupied){
  const route=rt.graph.route(home,rt.all.filter(q=>q.id!==home.id));
  if(route?.path?.length>1){let travel=rt.safeGap+1;
   for(let i=1;i<route.path.length;i++){const a=route.path[i-1],b=route.path[i],d=distance(a,b);
    if(travel<=d){const at={x:a.x+(b.x-a.x)*travel/d,z:a.z+(b.z-a.z)*travel/d,angle:angle(b,a)};
     if(![...rt.cars.values()].some(q=>q.at&&distance(q.at,at)<rt.safeGap)){car.at=at;const back=fromPoint(rt,at,[home]);if(back)setLeg(car,back,home,'to-home');}
     break
    }travel-=d;
   }
  }
 }
 return car;
}
function park(car,phase){
 car.phase=phase;car.speed=0;car.waitingReason=null;car.signalId=null;car.waitSince=null;car.dwell=phase==='working'?18:phase==='errand'?8:10;
 if(phase==='home')car.serial++;
}
function reached(car){park(car,car.phase==='to-work'?'working':car.phase==='to-errand'?'errand':'home')}
function setLeg(car,route,goal,phase){
 if(!route?.path?.length||!finite(car.at)||distance(car.at,route.path[0])>EPS)return false;
 const path=[pos(car.at),...route.path.slice(1).map(pos)].filter((p,i,a)=>!i||distance(p,a[i-1])>EPS);
 if(path.length>1&&Math.cos(angle(path[0],path[1])-car.at.angle)<0)car.speed=0;
 car.goalId=goal.id;car.goal=goalName(goal);car.path=Object.freeze(path.map(p=>Object.freeze(p)));car.segment=0;car.progress=0;car.length=length(path);car.phase=phase;car.waitingReason=null;car.signalId=null;car.waitSince=null;
 if(path.length<2){reached(car);return true}
 return true;
}
function startLeg(rt,car,goal,phase,route=null){
 if(!goal||!car.at)return false;
 return setLeg(car,route||fromPoint(rt,car.at,[goal]),goal,phase);
}
function strand(car,goal,phase){
 if(goal){car.goalId=goal.id;car.goal=goalName(goal)}
 car.deferred={id:car.goalId,phase};car.phase='stranded';car.speed=0;car.waitingReason=null;car.signalId=null;car.waitSince=null;car.path=[];car.segment=0;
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
 if(!car.at){const p=homePoint(rt,home);if(!p||[...rt.cars.values()].some(q=>q!==car&&q.at&&distance(q.at,p)<rt.safeGap)){car.dwell=2;return}car.at={...pos(p),angle:0}}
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
 const rt={cars:new Map(),signals:new Map(),terminals:new Map(),time:0,town:null,graph:null,key:null,maxVehicles:Math.max(0,Math.floor(maxVehicles)),graphFactory,speedLimit,safeGap};
 syncResidentTraffic(rt,town);return rt;
}
export function syncResidentTraffic(rt,town){
 const key=signature(town),changed=key!==rt.key;rt.town=town;
 rt.all=sites(town);rt.siteById=new Map(rt.all.map(p=>[p.id,p]));
 if(changed||!rt.graph){rt.graph=rt.graphFactory(town);rt.jobs=employment(town,rt.graph.route).jobs;const previous=rt.signals;rt.signals=new Map((rt.graph.junctions||[]).map(p=>{const id=keyPoint(p),old=previous.get(id);return [id,old||{id,...pos(p),ownerId:null,entered:false,waiting:0}]}));rt.key=key}
 const homes=rt.all.filter(p=>p.resident?.id).reverse(),byResident=new Map(homes.map(p=>[p.resident.id,p]));
 for(const [id,car] of rt.cars){const home=byResident.get(id);if(!home){rt.cars.delete(id);continue}car.homeId=home.id;
  if(changed){if(movingPhase(car.phase)||car.phase==='stranded')replan(rt,car);else if(car.phase==='home'){const entrance=homePoint(rt,home);car.goalId=home.id;car.goal=goalName(home);if(car.at&&(!entrance||distance(car.at,entrance)>EPS)){if(!startLeg(rt,car,home,'to-home'))strand(car,home,'to-home')}else if(!car.at&&entrance&&!([...rt.cars.values()].some(q=>q!==car&&q.at&&distance(q.at,entrance)<rt.safeGap)))car.at={...pos(entrance),angle:0}}else if(['working','errand'].includes(car.phase)&&!site(rt,car.goalId)){if(!startLeg(rt,car,home,'to-home'))strand(car,home,'to-home')}}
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
function endpoint(car){return movingPhase(car.phase)&&car.path.length?car.path.at(-1):null}
function remaining(car){return movingPhase(car.phase)&&car.at?Math.max(0,car.length-car.progress):Infinity}
function signalPhase(rt,signal){
 const cycle=(GREEN+ALL_RED)*2,t=(rt.time+seed(signal.id)%17)%cycle;
 if(t<GREEN)return 'ns';
 if(t<GREEN+ALL_RED)return 'all-red';
 if(t<GREEN*2+ALL_RED)return 'ew';
 return 'all-red';
}
function upcoming(rt,c){
 if(!movingPhase(c.phase)||!c.at)return null;
 let immediate=null,insideDistance=STOP-.1;
 for(const sig of rt.signals.values()){if(sig.ownerId===c.id)continue;const d=distance(c.at,sig);if(d<insideDistance){insideDistance=d;immediate=sig}}
 if(immediate){const d=course(c);if(d)return {signal:immediate,distance:0,index:c.segment,axis:heading(d),inside:true};}
 let from=c.at,d=0;
 for(let i=c.segment+1;i<c.path.length;i++){
  const p=c.path[i],segmentLength=distance(from,p);
  d+=segmentLength;const signal=rt.signals.get(keyPoint(p));
  if(signal&&d<=APPROACH+STOP)return {signal,distance:d,index:i,axis:heading({x:p.x-from.x,z:p.z-from.z}),inside:d<STOP-.1};
  if(d>APPROACH+STOP)break;from=p;
 }
 return null;
}
function terminalCaps(rt,cars){
 // A terminal slot is a logical occupancy lock on the exact driveway
 // centreline. Even when the renderer has no curb bay, a second car cannot
 // arrive at the same point. It waits on the actual inbound road instead.
 const caps=new Map(),byId=rt.cars;
 for(const [id,t] of rt.terminals){
  const c=byId.get(t.ownerId),end=c&&endpoint(c);
  if(!c?.at||(!t.arrived&&(!end||keyPoint(end)!==id))||(t.arrived&&distance(c.at,t.point)>CLEAR))rt.terminals.delete(id);
 }
 // Claim an existing parked car before assigning new arrivals.
 for(const c of cars)if(c.at&&!movingPhase(c.phase)&&c.phase!=='stranded'){
  const id=keyPoint(c.at),old=rt.terminals.get(id);
  if(!old)rt.terminals.set(id,{point:pos(c.at),ownerId:c.id,arrived:true});
 }
 const candidates=cars.filter(c=>endpoint(c)&&remaining(c)<=APPROACH).sort((a,b)=>remaining(a)-remaining(b)||(a.waitSince??rt.time)-(b.waitSince??rt.time)||String(a.id).localeCompare(String(b.id)));
 for(const c of candidates){const end=endpoint(c),id=keyPoint(end),owner=rt.terminals.get(id);
  if(!owner)rt.terminals.set(id,{point:pos(end),ownerId:c.id,arrived:false});
  else if(!owner.arrived&&owner.ownerId!==c.id){
   // Never reserve the last metres for a follower behind the actual head
   // of the same lane (e.g. after rerouting the head onto a shorter approach).
   const old=byId.get(owner.ownerId),a=old&&course(old),b=course(c);
   if(a&&b&&old.at&&c.at&&a.x*b.x+a.z*b.z>.995&&remaining(c)<remaining(old)-EPS){const dx=c.at.x-old.at.x,dz=c.at.z-old.at.z;if(dx*a.x+dz*a.z>EPS&&Math.abs(dx*a.z-dz*a.x)<.18)owner.ownerId=c.id}
  }
 }
 for(const c of cars){const end=endpoint(c);if(!end)continue;const owner=rt.terminals.get(keyPoint(end));if(owner&&owner.ownerId!==c.id)caps.set(c.id,Math.max(0,remaining(c)-Math.max(rt.safeGap,CLEAR)))}
 return caps;
}
function updateSignals(rt,cars,records,terminal){
 const byId=rt.cars,approaches=new Map(),caps=new Map();
 for(const sig of rt.signals.values()){
  sig.waiting=0;const c=byId.get(sig.ownerId);
  if(!c?.at){sig.ownerId=null;sig.entered=false;continue}
  const delta=distance(c.at,sig);
  if(delta<=CLEAR)sig.entered=true;
  if((sig.entered&&delta>CLEAR)||(!sig.entered&&upcoming(rt,c)?.signal!==sig)){sig.ownerId=null;sig.entered=false}
 }
 // A car already inside a conflict zone must be allowed to clear, including
 // vehicles whose route was replanned at that exact junction after an edit.
 for(const c of cars){if(!c.at)continue;const up=upcoming(rt,c);if(up)approaches.set(c.id,up);}
 for(const sig of rt.signals.values()){
  if(sig.ownerId)continue;
  const inside=cars.filter(c=>c.at&&distance(c.at,sig)<STOP-.1).sort((a,b)=>distance(a.at,sig)-distance(b.at,sig)||String(a.id).localeCompare(String(b.id)));
  if(inside.length){sig.ownerId=inside[0].id;sig.entered=true;continue}
  const phase=signalPhase(rt,sig),queue=cars.filter(c=>{
   const up=approaches.get(c.id);if(!up||up.signal!==sig||up.distance>STOP+.75||up.axis!==phase)return false;
   // Never occupy a crossing while a terminal queue blocks the exit.
   if((terminal.get(c.id)??Infinity)<up.distance+CLEAR)return false;
   const d=course(c);if(d&&leaderCap(rt,c,d,records)<up.distance+CLEAR)return false;
   const out=c.path[up.index+1];
   if(out){const dd=distance(sig,out);if(dd>EPS){const dx=(out.x-sig.x)/dd,dz=(out.z-sig.z)/dd;
    for(const [q,dir] of records){if(q===c||!q.at||!dir)continue;const px=q.at.x-sig.x,pz=q.at.z-sig.z,ahead=px*dx+pz*dz,lateral=Math.abs(px*dz-pz*dx);
     if(ahead>=0&&ahead<CLEAR+rt.safeGap&&lateral<.25&&dir.x*dx+dir.z*dz>.8)return false}
   }}
   return true;
  }).sort((a,b)=>(a.waitSince??rt.time)-(b.waitSince??rt.time)||approaches.get(a.id).distance-approaches.get(b.id).distance||String(a.id).localeCompare(String(b.id)));
  if(queue.length){sig.ownerId=queue[0].id;sig.entered=false}
 }
 for(const c of cars){const up=approaches.get(c.id);if(!up)continue;const sig=up.signal;
  if(sig.ownerId===c.id)continue;
  const cap=Math.max(0,up.distance-STOP),reason=(terminal.get(c.id)??Infinity)<up.distance+CLEAR?'parking':signalPhase(rt,sig)===up.axis?'junction':'signal';
  caps.set(c.id,{cap,reason,id:sig.id});if(up.distance<=STOP+.5)sig.waiting++;
 }
 return caps;
}
function stepOnce(rt,dt){
 const cars=[...rt.cars.values()];rt.time+=dt;
 for(const c of cars){
  if(c.phase==='stranded')continue;
  if(!movingPhase(c.phase)){c.dwell=Math.max(0,c.dwell-dt);if(c.dwell<=EPS)nextLeg(rt,c)}
 }
 const records=cars.map(c=>[c,course(c)]),terminal=terminalCaps(rt,cars),signals=updateSignals(rt,cars,records,terminal);
 const moves=records.map(([c,d])=>{
  if(!d)return [c,d,0,0,null,null];
  const speed=Math.min(rt.speedLimit,c.speed+2.4*dt),desired=Math.min(d.d,speed*dt),follow=leaderCap(rt,c,d,records),park=terminal.get(c.id)??Infinity,signal=signals.get(c.id);
  const amount=Math.min(desired,follow,park,signal?.cap??Infinity);
  let reason=null,id=null;
  if(amount<desired-EPS){if(park<=amount+EPS)reason='parking';else if(signal&&signal.cap<=amount+EPS){reason=signal.reason;id=signal.id}else reason='following'}
  return [c,d,amount,Math.min(speed,amount/dt),reason,id];
 });
 for(const [c,d,amount,speed,reason,id] of moves){
  if(!d){if(movingPhase(c.phase)&&c.segment>=c.path.length-1)reached(c);continue}
  c.waitingReason=reason;c.signalId=id;c.waitSince=reason?(c.waitSince??rt.time):null;c.speed=speed;
  if(amount<=0)continue;
  c.at={x:c.at.x+d.x*amount,z:c.at.z+d.z*amount,angle:Math.atan2(d.x,d.z)};c.progress+=amount;
  if(d.d-amount<=EPS){c.at={...pos(d.to),angle:c.at.angle};c.segment++;
   if(c.segment>=c.path.length-1){const terminal=rt.terminals.get(keyPoint(c.at));if(terminal?.ownerId===c.id)terminal.arrived=true;reached(c)}
  }
 }
}
export function residentTrafficSignals(rt){
 return [...rt.signals.values()].map(s=>({id:s.id,x:s.x,z:s.z,phase:signalPhase(rt,s),ownerId:s.ownerId,waiting:s.waiting}));
}
export function stepResidentTraffic(rt,dtSeconds){
 if(Number.isFinite(dtSeconds)&&dtSeconds>0){let remaining=Math.min(dtSeconds,120);while(remaining>1e-8){const dt=Math.min(STEP,remaining);stepOnce(rt,dt);remaining-=dt}}
 return residentTrafficSnapshot(rt);
}
export function residentTrafficSnapshot(rt){
 return [...rt.cars.values()].map(c=>({id:c.id,homeId:c.homeId,goalId:c.goalId,destinationId:c.goalId,destination:c.goalId,goal:c.goal,phase:c.phase,label:waitLabels[c.waitingReason]||labels[c.phase],waitingReason:c.waitingReason??null,signalId:c.signalId??null,queued:!!c.waitingReason&&c.speed<.2,parkingState:c.waitingReason==='parking'?'queue':!movingPhase(c.phase)&&c.phase!=='stranded'?'terminal':'road',moving:movingPhase(c.phase)&&c.speed>0,parked:!movingPhase(c.phase)&&c.phase!=='stranded',back:c.phase==='to-home',at:c.at?{...c.at}:null,path:c.path,dwell:c.dwell,progress:c.progress,length:c.length,speed:c.speed,intendedGoalId:c.deferred?.id??c.goalId}));
}
