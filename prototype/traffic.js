// Deterministic microscopic road-traffic prototype.
// This module is deliberately isolated from the live game until its behaviour
// is covered by tests and the road editor can expose its controls.
const finite = Number.isFinite;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const distance = (a,b) => Math.hypot(b.x-a.x,b.z-a.z);

function preparePath(path) {
  if (!Array.isArray(path) || path.length < 2 ||
      !path.every(p => p && finite(p.x) && finite(p.z))) return null;
  const points = path.map(p => ({x:p.x,z:p.z}));
  const cumulative = [0];
  for (let i=1;i<points.length;i++) {
    const d=distance(points[i-1],points[i]);
    if (d < 1e-4) return null;
    cumulative.push(cumulative[i-1]+d);
  }
  const signature=points.map(p=>p.x+','+p.z).join(';');
  return {points,cumulative,length:cumulative.at(-1),signature};
}

export function createTrafficSimulation(options={}) {
  return {
    time:0,
    vehicles:new Map(),
    signals:new Map(),
    config:{
      acceleration:options.acceleration??2.8,
      braking:options.braking??6.5,
      safeGap:options.safeGap??2.8,
      headway:options.headway??1.15,
      maxStep:options.maxStep??.08,
      maxVehicles:options.maxVehicles??500,
    },
  };
}

export function addTrafficVehicle(sim, input) {
  if (!sim || !input || typeof input.id!=='string' || !input.id ||
      sim.vehicles.has(input.id) || sim.vehicles.size>=sim.config.maxVehicles) return false;
  const route=preparePath(input.path);
  const speedLimit=input.speedLimit??13.9;
  const length=input.length??4.5;
  if (!route || !finite(speedLimit) || speedLimit<=0 ||
      !finite(length) || length<1 || length>30) return false;
  const lane=input.lane??'default';
  const initialProgress=input.initialProgress??0;
  if(typeof lane!=='string'||!lane||!finite(initialProgress)||initialProgress<0||initialProgress>route.length)return false;
  sim.vehicles.set(input.id,{
    id:input.id,route,lane,kind:input.kind??'car',
    speedLimit,speed:0,length,progress:initialProgress,arrived:initialProgress>=route.length-1e-4,
  });
  return true;
}

export function removeTrafficVehicle(sim,id) {
  return !!sim?.vehicles.delete(id);
}

export function setTrafficSignal(sim,id,input) {
  if (!sim || typeof id!=='string' || !id || !input ||
      !finite(input.x) || !finite(input.z)) return false;
  const greenSeconds=input.greenSeconds??24;
  const redSeconds=input.redSeconds??24;
  const offset=input.offset??0;
  if (!['ns','ew'].includes(input.firstGreen??'ns') ||
      !finite(greenSeconds) || greenSeconds<3 || greenSeconds>180 ||
      !finite(redSeconds) || redSeconds<3 || redSeconds>180 ||
      !finite(offset)) return false;
  sim.signals.set(id,{id,x:input.x,z:input.z,greenSeconds,redSeconds,
    offset,firstGreen:input.firstGreen??'ns'});
  return true;
}

export function removeTrafficSignal(sim,id) {
  return !!sim?.signals.delete(id);
}

export function trafficSignalState(signal,time,direction) {
  if (!signal || !finite(time) || !['ns','ew'].includes(direction)) return 'none';
  const cycle=signal.greenSeconds+signal.redSeconds;
  const phase=((time+signal.offset)%cycle+cycle)%cycle;
  const green=phase<signal.greenSeconds?signal.firstGreen:
    (signal.firstGreen==='ns'?'ew':'ns');
  return green===direction?'green':'red';
}

function directionOf(a,b) {
  return Math.abs(b.x-a.x)>=Math.abs(b.z-a.z)?'ew':'ns';
}

function nextSignal(vehicle,sim) {
  const {points,cumulative}=vehicle.route;
  let best=null;
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z;
    const length=cumulative[i]-cumulative[i-1],den=dx*dx+dz*dz;
    for(const signal of sim.signals.values()) {
      const t=clamp(((signal.x-a.x)*dx+(signal.z-a.z)*dz)/den,0,1);
      const px=a.x+t*dx,pz=a.z+t*dz;
      if(Math.hypot(signal.x-px,signal.z-pz)>2.4) continue;
      const at=cumulative[i-1]+t*length;
      const ahead=at-vehicle.progress;
      if(ahead<-.2||ahead>18||best&&ahead>=best.distance)continue;
      best={signal,distance:ahead,direction:directionOf(a,b)};
    }
  }
  return best;
}

function positionAt(route,progress) {
  const {points,cumulative}=route;
  const d=clamp(progress,0,route.length);
  for(let i=1;i<points.length;i++) if(d<=cumulative[i]||i===points.length-1) {
    const span=cumulative[i]-cumulative[i-1],t=clamp((d-cumulative[i-1])/span,0,1);
    const a=points[i-1],b=points[i];
    return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,
      angle:Math.atan2(b.x-a.x,b.z-a.z)};
  }
  return {...points.at(-1),angle:0};
}

function substep(sim,dt) {
  const vehicles=[...sim.vehicles.values()].filter(v=>!v.arrived);
  const nextSpeeds=new Map();
  for(const v of vehicles) {
    let desired=v.speedLimit;
    // Same-lane following: maintain a physical gap and a time headway.
    let leader=null;
    for(const other of vehicles) {
      if(other===v||other.lane!==v.lane||other.route.signature!==v.route.signature)continue;
      const gap=other.progress-v.progress;
      if(gap>0&&(!leader||gap<leader.gap))leader={vehicle:other,gap};
    }
    if(leader) {
      const safe=sim.config.safeGap+v.speed*sim.config.headway;
      const available=leader.gap-(v.length+leader.vehicle.length)*.5;
      if(available<safe+8) {
        const followingSpeed=Math.max(0,leader.vehicle.speed+(available-safe)/Math.max(.1,sim.config.headway));
        desired=Math.min(desired,followingSpeed);
      }
    }
    const signal=nextSignal(v,sim);
    if(signal&&trafficSignalState(signal.signal,sim.time,signal.direction)==='red') {
      const stoppingDistance=v.speed*v.speed/(2*sim.config.braking)+1.4;
      if(signal.distance<=stoppingDistance+7) {
        desired=Math.min(desired,Math.sqrt(2*sim.config.braking*Math.max(0,signal.distance-1.4)));
      }
    }
    const rate=desired<v.speed?sim.config.braking:sim.config.acceleration;
    nextSpeeds.set(v.id,v.speed+clamp(desired-v.speed,-rate*dt,rate*dt));
  }
  for(const v of vehicles) {
    v.speed=Math.max(0,nextSpeeds.get(v.id));
    v.progress=Math.min(v.route.length,v.progress+v.speed*dt);
    if(v.progress>=v.route.length-1e-4){v.progress=v.route.length;v.speed=0;v.arrived=true;}
  }
  sim.time+=dt;
}

export function stepTraffic(sim,seconds) {
  if(!sim||!finite(seconds)||seconds<0)return trafficSnapshot(sim);
  let remaining=Math.min(seconds,30);
  while(remaining>1e-9) {
    const dt=Math.min(remaining,sim.config.maxStep);
    substep(sim,dt);remaining-=dt;
  }
  return trafficSnapshot(sim);
}

export function trafficSnapshot(sim) {
  if(!sim)return {time:0,vehicles:[],signals:[],stats:{vehicles:0,active:0,arrived:0,stopped:0,averageSpeed:0,congestion:0,lanes:[]}};
  const all=[...sim.vehicles.values()];
  const vehicles=all.map(v=>({
    id:v.id,lane:v.lane,kind:v.kind,speed:v.speed,progress:v.progress,
    distanceRemaining:Math.max(0,v.route.length-v.progress),arrived:v.arrived,
    ...positionAt(v.route,v.progress),
  }));
  const active=all.filter(v=>!v.arrived);
  const stopped=active.filter(v=>v.speed<.5);
  const averageSpeed=active.length?active.reduce((n,v)=>n+v.speed,0)/active.length:0;
  const averageLimit=active.length?active.reduce((n,v)=>n+v.speedLimit,0)/active.length:0;
  const lanes=new Map();
  for(const v of active) {
    if(!lanes.has(v.lane))lanes.set(v.lane,[]);
    lanes.get(v.lane).push(v);
  }
  const laneStats=[...lanes].map(([lane,items])=>{
    const avg=items.reduce((n,v)=>n+v.speed,0)/items.length;
    const limit=items.reduce((n,v)=>n+v.speedLimit,0)/items.length;
    return {lane,vehicles:items.length,stopped:items.filter(v=>v.speed<.5).length,
      averageSpeed:avg,congestion:clamp(1-avg/limit,0,1)};
  });
  const signals=[...sim.signals.values()].map(s=>({
    id:s.id,x:s.x,z:s.z,ns:trafficSignalState(s,sim.time,'ns'),
    ew:trafficSignalState(s,sim.time,'ew'),
  }));
  return {time:sim.time,vehicles,signals,stats:{
    vehicles:all.length,active:active.length,arrived:all.length-active.length,
    stopped:stopped.length,averageSpeed,
    congestion:averageLimit?clamp(1-averageSpeed/averageLimit,0,1):0,
    lanes:laneStats,
  }};
}
