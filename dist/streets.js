// Geometry in world metres. Old plot coordinates are converted only at the boundary.
export const sites=t=>t.plots.concat(t.frontages||[]).filter(p=>!p.removed);
export const gridRadius=t=>t.gridRadius??t.radius;
export const extent=t=>({x:(t.radius+1)*12+36,z:(t.radius+.5)*12+36});
// Stable saved grid addresses are independent of the editable world layout.
const core=(plotId,x,z,doorZ)=>Object.freeze({plotId,x,z,door:Object.freeze({x:0,z:doorZ}),angle:x<0?Math.PI/2:-Math.PI/2});
export const CORE_SITE_LAYOUT=Object.freeze({
 shop:core('plot:-1:0',-5.5,-8,-9),hotel:core('plot:1:-1',5.5,-8,-7),
 player:core('plot:0:0',-5.5,0,-1),vet:core('plot:0:1',5.5,0,1),
 park:core('plot:0:-1',-5.5,8,7),home2:core('plot:1:0',5.5,8,9),
});
export const isCorePlot=p=>!!p&&Object.hasOwn(CORE_SITE_LAYOUT,p.kind)&&CORE_SITE_LAYOUT[p.kind].plotId===p.id;
export function position(p){
 if(Number.isFinite(p?.wx)&&Number.isFinite(p?.wz))return {x:p.wx,z:p.wz};
 if(p?.door)return {x:p.x,z:p.z};
 if(isCorePlot(p)){const {x,z}=CORE_SITE_LAYOUT[p.kind];return {x,z}}
 return {x:p.x===0?0:Math.sign(p.x)*(Math.abs(p.x)+.5)*12,z:p.z*12};
}
export function siteDoor(p,town){
 if(!p||typeof p!=='object')return null;
 if(finite(p.door))return {x:p.door.x,z:p.door.z};
 if(isCorePlot(p))return {...CORE_SITE_LAYOUT[p.kind].door};
 const {x,z}=position(p);
 return finite({x,z})?{x,z:z+(town&&z===gridRadius(town)*12?-6:6)}:null;
}
export const siteAngle=p=>Number.isFinite(p?.angle)?p.angle:isCorePlot(p)?CORE_SITE_LAYOUT[p.kind].angle:0;
export function isCompactSite(p){const {x,z}=position(p);return isCorePlot(p)||(Math.abs(x)<11&&Math.abs(z)<12)}
export function siteFootprint(p){const {x,z}=position(p);return {x,z,angle:siteAngle(p),halfWidth:isCompactSite(p)?2.6:4.3,halfDepth:isCompactSite(p)?3.4:4.3}}

export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const mix=(a,b,u)=>({x:a.x+(b.x-a.x)*u,z:a.z+(b.z-a.z)*u});
const minus=(a,b)=>({x:a.x-b.x,z:a.z-b.z});
const cross=(a,b)=>a.x*b.z-a.z*b.x;
const dot=(a,b)=>a.x*b.x+a.z*b.z;
const clamp=t=>Math.max(0,Math.min(1,t));
export const pointKey=p=>Math.round(p.x*10000)+','+Math.round(p.z*10000);
export function project(p,{a,b}){
 const v=minus(b,a),u=clamp(dot(minus(p,a),v)/(dot(v,v)||1));
 const q=mix(a,b,u);
 return {q,d:distance(p,q),u};
}
function intersection(s,t){
 const v=minus(s.b,s.a),w=minus(t.b,t.a),r=minus(t.a,s.a),det=cross(v,w);
 if(Math.abs(det)<1e-8)return;
 const u=cross(r,w)/det,k=cross(r,v)/det;
 if(u>=-1e-7&&u<=1.0000001&&k>=-1e-7&&k<=1.0000001)return mix(s.a,s.b,clamp(u));
}
function overlaps(s,t){
 const v=minus(s.b,s.a),w=minus(t.b,t.a),length=distance(s.a,s.b);
 if(Math.abs(cross(v,w))>.035*length*distance(t.a,t.b))return false;
 if(Math.abs(cross(v,minus(t.a,s.a)))>1.8*length)return false;
 const a=dot(v,minus(t.a,s.a))/length,b=dot(v,minus(t.b,s.a))/length;
 return Math.min(length,Math.max(a,b))-Math.max(0,Math.min(a,b))>.25;
}
export const edges=path=>path.slice(1).map((b,i)=>({a:path[i],b}));
// A base edge ID is derived only from canonical world endpoints, never array
// index/radius. Edits survive expansions and dormant IDs may become active again.
function baseEdge(a,b,core=false){
 if(pointKey(a)>pointKey(b))[a,b]=[b,a];
 return {a,b,baseId:'base:'+pointKey(a)+'|'+pointKey(b),from:0,to:1,core};
}
export function rawBaseStreets(town){
 const result=[],seen=new Set(),limit=gridRadius(town)*12;
 function link(x,z,dx,dz,core=false){
  const edge=baseEdge({x,z},{x:x+dx,z:z+dz},core);
  if(!seen.has(edge.baseId)){seen.add(edge.baseId);result.push(edge)}
 }
 for(const side of [-1,1]){
  for(let x=12;x<=limit;x+=12)for(let z=-limit-6;z<limit+6;z+=6)link(side*x,z,0,6);
  for(let z=6;z<limit;z+=12)for(let x=-limit-12;x<limit+12;x+=6)
   if(z>=18||x< -12||x>=12)link(x,side*z,6,0);
  for(let x=12;x<limit+12;x+=6)link(side*x,0,side*6,0);
 }
 for(const p of town.plots)if(p.kind==='avenue'&&!p.removed){
  const {x,z}=position(p);
  for(const sign of [-1,1]){
   link(x,z,0,sign*6);link(x,z,sign*6,0);
   if(x===0)link(sign*6,z,sign*6,0);
  }
 }
 if(town.plots.some(isCorePlot)){
  // Same authored centre for every old save. Roads tie into the old outer
  // grid, while the six destinations now have separate ordinary entrances.
  for(let z=-18;z<18;z+=6)link(0,z,0,6,true);
  for(const z of [-4,4])for(let x=-12;x<12;x+=6)link(x,z,6,0,true);
 }
 return result;
}
const CUT_EPS=1e-10;
export function normalizeBaseRoadCuts(value){
 if(value===undefined)return [];
 if(!Array.isArray(value))return null;
 const byId=new Map();
 for(const cut of value){
  if(!cut||typeof cut!=='object'||typeof cut.id!=='string'||
   !Number.isFinite(cut.from)||!Number.isFinite(cut.to)||cut.from<0||cut.to>1||cut.from>=cut.to)return null;
  const match=cut.id.match(/^base:(-?\d+,-?\d+)\|(-?\d+,-?\d+)$/);
  if(!match||match[1]>=match[2]||![...match[1].split(','),...match[2].split(',')].every(x=>Number.isSafeInteger(Number(x))&&String(Number(x))===x))return null;
  const [ax,az]=match[1].split(',').map(Number),[bx,bz]=match[2].split(',').map(Number);
  if((ax!==bx&&az!==bz)||Math.abs(ax-bx)+Math.abs(az-bz)!==60000)return null;
  if(!byId.has(cut.id))byId.set(cut.id,[]);
  byId.get(cut.id).push({id:cut.id,from:cut.from,to:cut.to});
 }
 const merged=[];
 for(const id of [...byId.keys()].sort()){
  const cuts=byId.get(id).sort((a,b)=>a.from-b.from||a.to-b.to);let previous;
  for(const cut of cuts){
   if(previous&&cut.from<=previous.to+CUT_EPS)previous.to=Math.max(previous.to,cut.to);
   else {previous=cut;merged.push(previous)}
  }
 }
 return merged;
}
export function baseStreets(town){
 const cuts=normalizeBaseRoadCuts(town.baseRoadCuts)||[],byId=new Map();
 for(const cut of cuts){if(!byId.has(cut.id))byId.set(cut.id,[]);byId.get(cut.id).push(cut)}
 const result=[];
 for(const edge of rawBaseStreets(town)){
  let from=0;
  const add=to=>{if(to-from>CUT_EPS)result.push({...edge,a:mix(edge.a,edge.b,from),b:mix(edge.a,edge.b,to),from,to})};
  for(const cut of byId.get(edge.baseId)||[]){add(cut.from);from=Math.max(from,cut.to)}
  add(1);
 }
 return result;
}
export const custom=t=>(t.roads||[]).flatMap(r=>edges(r.path));
export function nearest(point,segments){
 let best;
 for(const s of segments){
  const hit=project(point,s);
  if(!best||hit.d<best.d)best={...hit,...s};
 }
 return best;
}
export function snap(town,p){
 const hit=nearest(p,baseStreets(town).concat(custom(town)));
 if(!hit||hit.d>=1.6)return p;
 // A finger can land just inside the last metre of an existing street.
 // Connect to its end instead of creating a tiny overlapping segment.
 const end=distance(p,hit.a)<distance(p,hit.b)?hit.a:hit.b;
 return distance(p,end)<1.6?{...end}:hit.q;
}
function rounded(points){
 const path=[points[0]];
 for(let i=1;i<points.length-1;i++){
  const a=points[i-1],p=points[i],b=points[i+1];
  const d=distance(a,p),e=distance(p,b),r=Math.min(4,d*.35,e*.35);
  const start=mix(p,a,r/d),end=mix(p,b,r/e);
  path.push(start);
  for(let k=1;k<=6;k++){
   const u=k/6;
   path.push(mix(mix(start,p,u),mix(p,end,u),u));
  }
 }
 path.push(points.at(-1));return path;
}
const finite=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z);
const occupied=t=>sites(t).concat(t.zones||[]).filter(p=>!['vacant','avenue'].includes(p.kind));
function localPoint(p,foot){
 const x=p.x-foot.x,z=p.z-foot.z,c=Math.cos(foot.angle),s=Math.sin(foot.angle);
 return {x:c*x-s*z,z:s*x+c*z};
}
function crossesFootprint(segment,site,clearance=1.15){
 const foot=siteFootprint(site),a=localPoint(segment.a,foot),b=localPoint(segment.b,foot);
 let lo=0,hi=1;
 for(const [k,r] of [['x',foot.halfWidth+clearance],['z',foot.halfDepth+clearance]]){
  const delta=b[k]-a[k];
  if(Math.abs(delta)<1e-12){if(Math.abs(a[k])>=r)return false;continue}
  const u=(-r-a[k])/delta,v=(r-a[k])/delta;
  lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
 }
 return lo<hi-1e-9;
}
function buildingNearSite(existing,site){
 if(!isCompactSite(existing)&&!isCompactSite(site))return distance(position(existing),site)<8.6;
 // Separating axes of both oriented parcels: two rotated compact buildings
 // must not overlap just because one was approximated by an undersized disk.
 const a=siteFootprint(existing),b=siteFootprint(site);
 const axes=f=>[{x:Math.cos(f.angle),z:-Math.sin(f.angle)},{x:Math.sin(f.angle),z:Math.cos(f.angle)}];
 const aa=axes(a),bb=axes(b),delta={x:b.x-a.x,z:b.z-a.z};
 const reach=(f,local,axis)=>f.halfWidth*Math.abs(dot(local[0],axis))+f.halfDepth*Math.abs(dot(local[1],axis));
 return [...aa,...bb].every(axis=>Math.abs(dot(delta,axis))<reach(a,aa,axis)+reach(b,bb,axis)+.15);
}
// A manually restored short base section must use actual saved cut
// boundaries, not arbitrary points on a deleted road. Snap the two taps to
// those boundaries only if the whole straight gap was cut. This exception
// is useful after reload, when the in-session Undo is no longer available.
function exactShortBaseGap(t,points){
 if(points.length!==2||distance(points[0],points[1])<.001)return null;
 const cuts=normalizeBaseRoadCuts(t.baseRoadCuts);
 if(!cuts?.length)return null;
 const bases=new Map(rawBaseStreets(t).map(edge=>[edge.baseId,edge])),gaps=[];
 for(const cut of cuts){const edge=bases.get(cut.id);if(edge)gaps.push({a:mix(edge.a,edge.b,cut.from),b:mix(edge.a,edge.b,cut.to)})}
 const SNAP=.12,EPS=2e-4;
 const candidates=point=>{
  const found=new Map();
  for(const gap of gaps)for(const q of [gap.a,gap.b]){
   const d=distance(point,q);if(d<=SNAP&&!found.has(pointKey(q)))found.set(pointKey(q),{point:q,d});
  }
  return [...found.values()];
 };
 function covered(a,b){
  const len=distance(a,b);if(len<.001||len>2.5+EPS)return false;
  const direction={x:(b.x-a.x)/len,z:(b.z-a.z)/len},intervals=[];
  for(const gap of gaps){
   const u=minus(gap.a,a),v=minus(gap.b,a);
   if(Math.abs(cross(direction,u))>EPS||Math.abs(cross(direction,v))>EPS)continue;
   const x=dot(direction,u),y=dot(direction,v),lo=Math.max(0,Math.min(x,y)),hi=Math.min(len,Math.max(x,y));
   if(hi>=lo-EPS)intervals.push([lo,hi]);
  }
  intervals.sort((a,b)=>a[0]-b[0]);let reach=0;
  for(const [lo,hi] of intervals){if(lo>reach+EPS)return false;reach=Math.max(reach,hi);if(reach>=len-EPS)return true}
  return false;
 }
 let best=null;
 for(const a of candidates(points[0]))for(const b of candidates(points[1]))if((!best||a.d+b.d<best.d)&&covered(a.point,b.point))best={path:[{...a.point},{...b.point}],d:a.d+b.d};
 return best?.path||null;
}
export function roadProposal(t,points,curved=true,minSegmentLength=2.5){
 if(points.length<2)return {error:'Укажи следующую точку'};
 if(points.some(p=>!finite(p)))return {error:'Укажи точку на земле'};
 const minimum=Number.isFinite(minSegmentLength)?Math.max(.001,Math.min(2.5,minSegmentLength)):2.5;
 if(edges(points).some(s=>distance(s.a,s.b)+1e-8<minimum)){
  const restored=exactShortBaseGap(t,points);
  if(!restored)return {error:'Поставь точки чуть дальше друг от друга'};
  points=restored;
 }
 const path=curved?rounded(points):points.slice(),line=edges(path),old=baseStreets(t).concat(custom(t));
 const buildings=occupied(t);
 let length=0,connected=false;
 for(const [i,s] of line.entries()){
  const d=distance(s.a,s.b);length+=d;
  if(!Number.isFinite(d)||d<.0001)return {error:'Измени направление поворота'};
  if(buildings.some(p=>isCompactSite(p)?crossesFootprint(s,p):project(position(p),s).d<5.05))return {error:'На пути здание'};
  if(old.some(e=>overlaps(s,e))||line.slice(0,i).some(e=>overlaps(s,e)))return {error:'Здесь уже есть дорога'};
  if(old.some(e=>intersection(s,e)||project(s.a,e).d<.001||project(s.b,e).d<.001))connected=true;
 }
 return {path,cost:Math.ceil(length*1.6),length,connected};
}
export function frontage(t,kind,point,skipId){
 const streets=baseStreets(t).concat(custom(t)),hit=nearest(point,streets);
 if(!hit||hit.d>12)return {error:'Выбери место ближе к дороге'};
 const v=minus(hit.b,hit.a),len=distance(hit.a,hit.b);
 const side=cross(v,minus(point,hit.q))<0?-1:1;
 const normal={x:-side*v.z/len,z:side*v.x/len};
 const site={kind,x:hit.q.x+normal.x*5.45,z:hit.q.z+normal.z*5.45,door:hit.q,angle:Math.atan2(-normal.x,-normal.z)};
 if(!finite(site))return {error:'Здесь нет места для здания'};
 if(streets.some(s=>isCompactSite(site)?crossesFootprint(s,site):project(site,s).d<4.96))return {error:'Отступи от поворота или перекрёстка'};
 if(occupied(t).some(p=>(!skipId||p.id!==skipId)&&buildingNearSite(p,site)))return {error:'Рядом уже стоит здание'};
 return {site};
}

// Cut at exact intersections and entrance projections, keeping the saved polylines intact.
export function network(t){
 const base=baseStreets(t),all=base.concat(custom(t)),nodes=new Map(),junctions=[];
 const cuts=all.map(s=>[s.a,s.b]);
 for(let i=0;i<all.length;i++){
  // Existing outer base edges already meet at endpoints. The new compact
  // centre cross-streets also intersect the middle of old base edges.
  if(i<base.length&&!all[i].core)continue;
  for(let j=0;j<i;j++){const p=intersection(all[i],all[j]);if(p){cuts[i].push(p);cuts[j].push(p)}}
 }
 for(const p of [...sites(t).filter(p=>p.door||isCorePlot(p)),...t.zones||[]]){
  const door=siteDoor(p,t);if(!door)continue;
  for(let i=0;i<all.length;i++)if(project(door,all[i]).d<.0001)cuts[i].push(door);
 }
 function node(p){
  const k=pointKey(p);
  if(!nodes.has(k))nodes.set(k,{x:p.x,z:p.z,edges:new Map()});
  return nodes.get(k);
 }
 for(const [i,list] of cuts.entries()){
  const start=all[i].a;
  list.sort((a,b)=>distance(start,a)-distance(start,b));
  let prev;
  for(const p of list){
   const n=node(p);
   if(prev&&prev!==n){const d=distance(prev,n);prev.edges.set(n,d);n.edges.set(prev,d)}
   prev=n;
  }
 }
 for(const n of nodes.values())if(n.edges.size>=3)junctions.push({x:n.x,z:n.z});
 function entrance(p){
  if(!p||p.removed)return;
  const point=siteDoor(p,t);
  return finite(point)?nodes.get(pointKey(point)):undefined;
 }
 // Unique graph edges (not the original unsplit road polylines). A saved
 // route can outlive an edit that changes where an otherwise unchanged road
 // is cut into graph edges. Validation below uses continuous coverage, not
 // identity/equality of those transient graph nodes.
 const links=[];
 for(const [k,a] of nodes)for(const b of a.edges.keys())
  if(k<pointKey(b))links.push({a,b});
 const ROAD_EPS=2e-4,DEFAULT_SNAP=1e-4,MAX_SNAP=.75;
 function locateEdge(point,options){
  if(!finite(point))return null;
  const tolerance=options?.snapTolerance??DEFAULT_SNAP;
  if(!Number.isFinite(tolerance)||tolerance<0||tolerance>MAX_SNAP)return null;
  let best=null;
  for(const link of links){
   const hit=project(point,link);
   if(!best||hit.d<best.d){best={...hit,link};if(hit.d===0)break}
  }
  return best&&best.d<=tolerance+1e-9?best:null;
 }
 // Only a tiny numeric tolerance is permitted by default. Callers should
 // retain their centreline coordinate, not use the visual lane-offset mesh.
 // A larger explicit tolerance is bounded; a deleted road does not cause
 // unbounded nearest-road teleportation.
 function locate(point,options){
  const hit=locateEdge(point,options);
  return hit?{point:{...hit.q},distance:hit.d}:null;
 }
 function search(starts,places,first){
  if(!Array.isArray(places)||!places.length||!starts.length)return null;
  const ends=new Map();
  for(const p of places){const n=entrance(p);if(n)ends.set(n,p)}
  if(!ends.size)return null;
  const pending=new Set(),dist=new Map(),prev=new Map();
  for(const [n,cost] of starts){
   if(!n||!Number.isFinite(cost)||cost<0)continue;
   if(cost<(dist.get(n)??Infinity)){dist.set(n,cost);pending.add(n)}
  }
  while(pending.size){
   let at;
   for(const n of pending)if(!at||dist.get(n)<dist.get(at))at=n;
   pending.delete(at);
   if(ends.has(at)){
    const path=[];
    for(let n=at;n;n=prev.get(n))path.push({x:n.x,z:n.z});
    path.reverse();
    if(first){
     // A projected point can coincide with an existing endpoint. Preserve
     // the exact projected start, but do not add a zero-length waypoint.
     if(distance(first,path[0])<=1e-9)path[0]={...first};
     else path.unshift({...first});
    }
    return {path,destination:ends.get(at),length:dist.get(at)};
   }
   for(const [n,cost] of at.edges){
    const d=dist.get(at)+cost;
    if(d<(dist.get(n)??Infinity)){dist.set(n,d);prev.set(n,at);pending.add(n)}
   }
  }
  return null;
 }
 function route(home,places){
  const a=entrance(home);
  return a?search([[a,0]],places):null;
 }
 function routeFrom(point,places,options){
  const hit=locateEdge(point,options);
  if(!hit)return null;
  const {a,b}=hit.link,start=hit.q;
  // A virtual start can follow either direction of this real, undirected
  // edge. No graph mutation is needed, and both directions are searched
  // so a detour/U-turn is available after the network changes.
  return search([[a,distance(start,a)],[b,distance(start,b)]],places,start);
 }
 function isSegmentValid(a,b){
  if(!finite(a)||!finite(b))return false;
  const length=distance(a,b);
  if(length<=1e-9)return !!locateEdge(a,{snapTolerance:ROAD_EPS});
  const direction={x:(b.x-a.x)/length,z:(b.z-a.z)/length};
  const intervals=[];
  for(const link of links){
   const u=minus(link.a,a),v=minus(link.b,a);
   // Both endpoints must lie on the same straight road (within rounding
   // error). Merely touching/crossing a road cannot validate a shortcut.
   if(Math.abs(cross(direction,u))>ROAD_EPS||Math.abs(cross(direction,v))>ROAD_EPS)continue;
   const x=dot(direction,u),y=dot(direction,v);
   const lo=Math.max(0,Math.min(x,y)),hi=Math.min(length,Math.max(x,y));
   if(hi>=lo-ROAD_EPS)intervals.push([lo,hi]);
  }
  intervals.sort((a,b)=>a[0]-b[0]);
  let covered=0;
  for(const [lo,hi] of intervals){
   if(lo>covered+ROAD_EPS)return false;
   covered=Math.max(covered,hi);
   if(covered>=length-ROAD_EPS)return true;
  }
  return false;
 }
 function isPathValid(path){
  if(!Array.isArray(path)||!path.length||path.some(p=>!finite(p)))return false;
  if(path.length===1)return !!locateEdge(path[0],{snapTolerance:ROAD_EPS});
  for(let i=1;i<path.length;i++)if(!isSegmentValid(path[i-1],path[i]))return false;
  return true;
 }
 return {route,routeFrom,locate,isSegmentValid,isPathValid,junctions};
}
export function sampleRoute(path,travel){
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],d=distance(a,b);
  if(travel<=d||i===path.length-1)return {...mix(a,b,clamp(travel/d)),angle:Math.atan2(b.x-a.x,b.z-a.z)};
  travel-=d;
 }
 return {...path[0],angle:0};
}
