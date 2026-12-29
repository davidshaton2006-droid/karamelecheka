// Road profiles and lane geometry for the next city-builder milestone.
// This module is isolated from live saves until the road editor integration.
const finite=Number.isFinite;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);

export const ROAD_TYPES=Object.freeze({
  street:Object.freeze({label:'Улица',lanes:2,laneWidth:3.1,speedLimit:8.3,
    capacityPerLane:550,costPerMeter:4,maintenancePerMeter:.035,oneWay:false}),
  avenue:Object.freeze({label:'Проспект',lanes:4,laneWidth:3.35,speedLimit:13.9,
    capacityPerLane:850,costPerMeter:8,maintenancePerMeter:.065,oneWay:false}),
  arterial:Object.freeze({label:'Магистраль',lanes:4,laneWidth:3.6,speedLimit:19.4,
    capacityPerLane:1100,costPerMeter:13,maintenancePerMeter:.09,oneWay:false}),
  highway:Object.freeze({label:'Шоссе',lanes:6,laneWidth:3.7,speedLimit:27.8,
    capacityPerLane:1450,costPerMeter:20,maintenancePerMeter:.13,oneWay:false}),
  oneway:Object.freeze({label:'Односторонняя улица',lanes:1,laneWidth:3.25,speedLimit:11.1,
    capacityPerLane:800,costPerMeter:6,maintenancePerMeter:.05,oneWay:true}),
});

function cleanPath(path) {
  if(!Array.isArray(path)||path.length<2||
    !path.every(p=>p&&finite(p.x)&&finite(p.z)))return null;
  const points=path.map(p=>({x:p.x,z:p.z}));
  for(let i=1;i<points.length;i++)if(distance(points[i-1],points[i])<1e-4)return null;
  return points;
}

export function normalizeRoad(input) {
  if(!input||typeof input!=='object')return null;
  const path=cleanPath(input.path);
  if(!path)return null;
  const type=input.type??'street';
  const base=ROAD_TYPES[type];
  if(!base)return null;
  const lanes=input.lanes??base.lanes;
  const laneWidth=input.laneWidth??base.laneWidth;
  const speedLimit=input.speedLimit??base.speedLimit;
  const oneWay=input.oneWay??base.oneWay;
  if(!Number.isInteger(lanes)||lanes<1||lanes>8||
    !finite(laneWidth)||laneWidth<2.5||laneWidth>4.5||
    !finite(speedLimit)||speedLimit<2||speedLimit>40||
    typeof oneWay!=='boolean'||(!oneWay&&lanes%2!==0))return null;
  const length=path.slice(1).reduce((n,p,i)=>n+distance(path[i],p),0);
  return {type,path,length,lanes,laneWidth,speedLimit,oneWay};
}

function vertexNormal(path,index) {
  const p=path[index];
  if(index===0||index===path.length-1) {
    const a=path[index===0?0:index-1],b=path[index===0?1:index];
    const d=distance(a,b);
    return {x:-(b.z-a.z)/d,z:(b.x-a.x)/d};
  }
  const a=path[index-1],b=path[index],c=path[index+1];
  const d1=distance(a,b),d2=distance(b,c);
  const n1={x:-(b.z-a.z)/d1,z:(b.x-a.x)/d1};
  const n2={x:-(c.z-b.z)/d2,z:(c.x-b.x)/d2};
  const mx=n1.x+n2.x,mz=n1.z+n2.z,ml=Math.hypot(mx,mz);
  if(ml<1e-6)return n2;
  const m={x:mx/ml,z:mz/ml};
  const denom=m.x*n2.x+m.z*n2.z;
  const scale=Math.abs(denom)<.35?2.85:clamp(1/denom,-2.85,2.85);
  return {x:m.x*scale,z:m.z*scale};
}

export function laneGeometry(input) {
  const road=normalizeRoad(input);
  if(!road)return [];
  const half=road.oneWay?0:road.lanes/2;
  const lanes=[];
  for(let index=0;index<road.lanes;index++) {
    const forward=road.oneWay||index>=half;
    const side=road.oneWay?index-(road.lanes-1)/2:index-(road.lanes-1)/2;
    const offset=side*road.laneWidth;
    const points=road.path.map((p,i)=>{
      const n=vertexNormal(road.path,i);
      return {x:p.x+n.x*offset,z:p.z+n.z*offset};
    });
    if(!forward)points.reverse();
    lanes.push({index,direction:forward?'forward':'reverse',
      speedLimit:road.speedLimit,path:points});
  }
  return lanes;
}

export function roadMetrics(input) {
  const road=normalizeRoad(input);
  if(!road)return null;
  const base=ROAD_TYPES[road.type];
  return {
    type:road.type,label:base.label,length:road.length,lanes:road.lanes,
    laneWidth:road.laneWidth,speedLimit:road.speedLimit,oneWay:road.oneWay,
    capacityPerHour:road.lanes*base.capacityPerLane,
    constructionCost:Math.ceil(road.length*base.costPerMeter),
    maintenancePerHour:road.length*base.maintenancePerMeter,
  };
}
