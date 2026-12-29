import {network,sites,baseStreets,custom,edges,project,nearest,distance,frontage,roadProposal,sampleRoute} from './streets.js?v=060';

const employers={shop:3,vet:3,hotel:3,market:4,clinic:3,inn:3,nursery:2,hall:5,garden:1};
export function employment(t,route=network(t).route){
 const all=sites(t),free=new Map(),jobs=new Map();
 let capacity=0;
 for(const p of all)if(employers[p.kind]){
  const n=employers[p.kind]*p.level;free.set(p,n);capacity+=n;
 }
 for(const p of all.filter(p=>p.resident)){
  const choices=[...free.keys()];
  const trip=route(p,choices);
  if(!trip)continue;
  const q=trip.destination,n=free.get(q)-1;
  if(n)free.set(q,n);else free.delete(q);
  jobs.set(p.id,trip);
 }
 return {jobs,capacity,free};
}

// Each resident has a persistent, clock-derived daily commute. Cars stay
// parked at the route endpoints during work/home dwell periods; they never
// disappear at the end of a road or jump back to the route origin.
export function commute(home,trip,now){
 if(!trip||!Array.isArray(trip.path)||trip.path.length<2||!Number.isFinite(trip.length)||trip.length<=0)
  return {label:'Ищет дорогу',goal:null,moving:false,back:false,phase:'idle',at:null};
 const duration=Math.max(6,trip.length/3.6),workDwell=18,homeDwell=12,period=duration*2+workDwell+homeDwell;
 let seed=0;
 for(const c of String(home.id||''))seed=(seed*31+c.charCodeAt(0))%997;
 const time=((now/1000+seed*3.71)%period+period)%period;
 let progress=0,back=false,moving=false,phase='home',label='Дома';
 if(time<duration){
  progress=time/duration;moving=true;phase='to-work';label='Едет на работу';
 }else if(time<duration+workDwell){
  progress=1;phase='working';label='На работе';
 }else if(time<duration*2+workDwell){
  back=true;progress=1-(time-duration-workDwell)/duration;moving=true;phase='to-home';label='Едет домой';
 }else{
  progress=0;phase='home';label='Дома';
 }
 const at=sampleRoute(trip.path,trip.length*progress);
 return {moving,back,phase,label,goal:trip.destination?.name||trip.destination?.kind||'Работа',at};
}

export function zonePlan(t,kind,point){
 if(!point)return {error:'Коснись земли вдоль улицы'};
 const near=nearest(point,baseStreets(t).concat(custom(t)));
 if(!near||near.d>12)return {error:'Нужна дорога рядом'};
 const angle=Math.atan2(near.b.z-near.a.z,near.b.x-near.a.x);
 const lots=[];
 for(const d of [0,-9.6,9.6]){
  const xy={x:point.x+Math.cos(angle)*d,z:point.z+Math.sin(angle)*d};
  const plan=frontage({...t,zones:[...t.zones||[],...lots]},kind,xy);
  if(!d&&plan.error)return plan;
  if(plan.site&&(!d||distance(lots[0],plan.site)<11&&Math.cos(plan.site.angle-lots[0].angle)>.65))lots.push(plan.site);
 }
 return {lots,cost:0};
}

const road=path=>({path,length:edges(path).reduce((sum,s)=>sum+distance(s.a,s.b),0)});
// Split the selected street only at real intersections, never at the small
// tessellation edges that make a bend look smooth.
export function section(t,point){
 const roads=t.roads||[],hit=nearest(point,custom(t));
 if(!hit||hit.d>2.6)return null;
 const index=roads.findIndex(r=>r.path.includes(hit.a));
 const path=roads[index].path,joins=network(t).junctions;
 let run=[path[0]],chosen=false,selected;
 const keep=roads.filter((_,i)=>i!==index);
 for(const s of edges(path)){
  const cuts=joins.map(p=>project(p,s)).filter(h=>h.d<.0001&&h.u>.00001&&h.u<.99999)
   .sort((a,b)=>a.u-b.u).map(h=>h.q);
  for(const p of [...cuts,s.b]){
   if(s.a===hit.a&&project(hit.q,{a:run.at(-1),b:p}).d<.0001&&!selected)chosen=true;
   run.push(p);
   if(p===path.at(-1)||joins.some(j=>distance(j,p)<.0001)){
    if(chosen)selected=road(run);else keep.push(road(run));
    run=[p];chosen=false;
   }
  }
 }
 return selected?{selected,keep,original:t.roads}:null;
}
export function revision(t,part,points,curved){
 if(!part||t.roads!==part.original)return {error:'Выбери участок новой улицы'};
 if(t.delivery)return {error:'Дождись завершения выезда'};
 const next={...t,roads:part.keep.slice()};
 let cost=0,path;
 if(points){
  const plan=roadProposal(next,points,curved);
  if(plan.error)return plan;
  path=plan.path;
  cost=Math.ceil(plan.cost*.4);
  next.roads.push(road(path));
 }
 const before=employment(t),after=employment(next);
 const lost=[...before.jobs.keys()].filter(id=>!after.jobs.has(id)).length;
 const linked=city=>{
  const route=network(city).route,all=sites(city);
  return new Set(all.filter(p=>p.resident&&route(p,all.filter(q=>['clinic','vet'].includes(q.kind)))).map(p=>p.id));
 };
 const access=linked(next),isolated=[...linked(t)].filter(id=>!access.has(id)).length;
 return {roads:next.roads,cost,path,lost,isolated};
}

export function zoneDemand(t){
 const route=network(t).route,{free}=employment(t,route);
 const homes=sites(t).filter(p=>p.resident);
 return (p)=>{
  if(p.kind==='market'){
   const visit=route(p,homes);
   return visit&&visit.length<=120?'':'Нужны покупатели в пределах 120 м по дороге';
  }
  const trip=route(p,[...free.keys()]);
  if(!trip)return 'Нужны доступные рабочие места';
  const q=trip.destination,n=free.get(q)-1;
  if(n)free.set(q,n);else free.delete(q);
  return '';
 };
}
