// Renderer-independent traffic geometry. The saved/simulated road path is a
// centreline in world metres. The visual car's headlights face local +Z.
// No clocks, simulation state or Three.js objects are mutated here.
const EPS=1e-6;
const finite=Number.isFinite;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const point=p=>p&&finite(p.x)&&finite(p.z);
const add=(a,b)=>({x:a.x+b.x,z:a.z+b.z});
const sub=(a,b)=>({x:a.x-b.x,z:a.z-b.z});
const mul=(a,u)=>({x:a.x*u,z:a.z*u});
const dot=(a,b)=>a.x*b.x+a.z*b.z;
const cross=(a,b)=>a.x*b.z-a.z*b.x;
const length=v=>Math.hypot(v.x,v.z);
const unit=v=>{const d=length(v);return d>EPS?mul(v,1/d):{x:0,z:1}};
const right=d=>({x:d.z,z:-d.x});
const yaw=d=>Math.atan2(d.x,d.z);
const lerp=(a,b,u)=>add(mul(a,1-u),mul(b,u));
const smooth=u=>u*u*(3-2*u);
const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const pose=(p,d)=>({...p,angle:yaw(d),visible:true});
function curvePose(c,u){
 const [a,b,d]=c;const p=lerp(lerp(a,b,u),lerp(b,d,u),u),v=add(mul(sub(b,a),1-u),mul(sub(d,b),u));return pose(p,unit(v));
}
function cubicPose(curve,u){const [a,b,c,d]=curve,p=lerp(lerp(lerp(a,b,u),lerp(b,c,u),u),lerp(lerp(b,c,u),lerp(c,d,u),u),u),v=add(add(mul(sub(b,a),(1-u)**2),mul(sub(c,b),2*u*(1-u))),mul(sub(d,c),u*u));return pose(p,unit(v))}
function prepareDirectional(points,offset,radius){
 const segments=[],cumulative=[0];
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],delta=sub(b,a),len=length(delta),d=unit(delta);segments.push({a,b,len,d,r:right(d),from:cumulative.at(-1)});cumulative.push(cumulative.at(-1)+len)}
 const bends=[];
 for(let i=1;i<points.length-1;i++){
  const incoming=segments[i-1],outgoing=segments[i],p=points[i],alignment=clamp(dot(incoming.d,outgoing.d),-1,1);
  if(alignment>.999999)continue;
  const maxTrim=Math.min(incoming.len,outgoing.len)*.46;
  const turn=Math.acos(alignment),required=offset*Math.tan(turn/2)+.10;
  // A miter in the correct lane, with a quadratic join whose tangent at
  // each end is the road's own tangent. Limit the trim so neighbouring
  // turns cannot overlap (particularly on already-rounded custom roads).
  const trim=Math.min(maxTrim,alignment<-.999?Math.max(radius,offset):Math.max(radius,required));
  if(trim<EPS)continue;
  const a=add(sub(p,mul(incoming.d,trim)),mul(incoming.r,offset));
  const b=add(add(p,mul(outgoing.d,trim)),mul(outgoing.r,offset));
  let control;
  if(alignment>-.999&&1+alignment>EPS){
   control=add(p,mul(add(incoming.r,outgoing.r),offset/(1+alignment)));
   if(dot(sub(control,a),incoming.d)<=EPS||dot(sub(b,control),outgoing.d)<=EPS)control=null;
  }
  if(control)bends.push({from:cumulative[i]-trim,to:cumulative[i]+trim,curve:[a,control,b]});
  else if(alignment<-.999999){
   // A literal reversal in a supplied polyline is a distinct semicircular
   // manoeuvre. It stays on the approach side of the dead-end centre.
   const center=sub(p,mul(incoming.d,trim));
   bends.push({from:cumulative[i]-trim,to:cumulative[i]+trim,uturn:{center,d:incoming.d,r:incoming.r,lateral:offset,longitudinal:trim}});
  }else{
   // Tight/short rounded corners use a cubic with matching road tangents
   // rather than extending a huge miter off-road.
   const h=Math.max(EPS,Math.min(trim*.55,length(sub(b,a))*.30));
   bends.push({from:cumulative[i]-trim,to:cumulative[i]+trim,cubic:[a,add(a,mul(incoming.d,h)),sub(b,mul(outgoing.d,h)),b]});
  }
 }
 return {points,segments,bends,length:cumulative.at(-1),offset};
}
export function prepareTrafficPath(path,{laneOffset=.55,cornerRadius=1.10}={}){
 if(!Array.isArray(path)||path.length<2||!path.every(point)||!finite(laneOffset)||laneOffset<0||!finite(cornerRadius)||cornerRadius<=0)return null;
 const clean=[];for(const p of path){const q={x:p.x,z:p.z};if(!clean.length||length(sub(q,clean.at(-1)))>EPS)clean.push(q)}
 if(clean.length<2)return null;
 const forward=prepareDirectional(clean,laneOffset,cornerRadius),reverse=prepareDirectional(clean.slice().reverse(),laneOffset,cornerRadius);return {length:forward.length,offset:laneOffset,forward,reverse};
}
function ellipseTurn({center,d,r,lateral,longitudinal},u){
 const t=Math.PI*u,p=add(center,add(mul(r,lateral*Math.cos(t)),mul(d,longitudinal*Math.sin(t))));
 const derivative=add(mul(r,-lateral*Math.sin(t)),mul(d,longitudinal*Math.cos(t)));
 return pose(p,unit(derivative));
}
function lanePose(route,travel){
 travel=clamp(travel,0,route.length);
 for(const bend of route.bends){if(travel<bend.from-EPS)break;if(travel<=bend.to+EPS){const u=clamp((travel-bend.from)/(bend.to-bend.from),0,1);return bend.curve?curvePose(bend.curve,u):bend.cubic?cubicPose(bend.cubic,u):ellipseTurn(bend.uturn,u)}}
 let s=route.segments.find(v=>travel<=v.from+v.len+EPS)||route.segments.at(-1);
 return pose(add(add(s.a,mul(s.d,clamp(travel-s.from,0,s.len))),mul(s.r,route.offset)),s.d);
}
function endInset(route,atStart){return Math.min(Math.max(.26,route.offset),route.length*.22,(atStart?route.segments[0]:route.segments.at(-1)).len*.40)}
function endArrival(route,end){return end==='home'?route.reverse:route.forward}
export function trafficTurnPose(prepared,{end='destination',progress=0}={}){
 if(!prepared?.length||!finite(progress)||!['home','destination'].includes(end))return null;
 const r=endArrival(prepared,end),s=r.segments.at(-1),inset=endInset(r,false),center=sub(s.b,mul(s.d,inset));
 return ellipseTurn({center,d:s.d,r:s.r,lateral:prepared.offset,longitudinal:inset},clamp(progress,0,1));
}
// The road graph is split at door projections/intersections, but adjacent
// collinear graph edges are one physical approach. A short final graph edge
// must not make a valid curb bay impossible or force a tiny visual manoeuvre.
function terminalRun(route,atStart){const list=atStart?route.segments:route.segments.slice().reverse(),d=list[0].d;let total=0;for(const s of list){if(dot(s.d,d)<.99999)break;total+=s.len}return total;}
function maneuverSpan(route,parking,atStart){return Math.min(route.length*.44,terminalRun(route,atStart)*.92,Math.max(2.25,Math.abs(parking?.setback||0)+1.15))}
function connector(start,end,u){
 // Parking/departure may involve reversing. Keep the displayed orientation
 // continuous even when the direction of movement differs from heading.
 const d=length(sub(end,start)),v1={x:Math.sin(start.angle),z:Math.cos(start.angle)},v2={x:Math.sin(end.angle),z:Math.cos(end.angle)},motion=unit(sub(end,start));
 const n1=dot(v1,motion)<0?mul(v1,-1):v1,n2=dot(v2,motion)<0?mul(v2,-1):v2;
 const p1=add(start,mul(n1,d*.28)),p2=sub(end,mul(n2,d*.28)),a=lerp(start,p1,u),b=lerp(p1,p2,u),c=lerp(p2,end,u),p=lerp(lerp(a,b,u),lerp(b,c,u),u);
 return {...p,angle:start.angle+angleDelta(start.angle,end.angle)*smooth(u),visible:true};
}
function departureFromParking(r,parking,targetTravel,u){
 const outgoing=r.segments[0],end=outgoing.a,d=outgoing.d,arrive=point(parking.arrivalDirection)?unit(parking.arrivalDirection):{x:Math.sin(parking.angle),z:Math.cos(parking.angle)},sameEndpoint=point(parking.endpoint)&&length(sub(parking.endpoint,end))<.08,alignment=clamp(dot(arrive,d),-1,1),target=lanePose(r,targetTravel);
 // A persisted curb bay can feed a different directed next leg. Use the
 // shared endpoint, not a diagonal straight across the opposing lane in
 // the middle of a block. The short initial segment must have room for it.
 if(!sameEndpoint||alignment>.9999||targetTravel<.35)return connector(parking,target,u);
 const trim=Math.min(Math.max(.48,r.offset*Math.tan(Math.min(Math.acos(alignment),2.55)*.5)+.16),targetTravel*.82,Math.max(.35,parking.setback||.9));
 if(trim<.20)return connector(parking,target,u);
 const ar=right(arrive),or=right(d),before=pose(add(sub(end,mul(arrive,trim)),mul(ar,r.offset)),arrive),after=pose(add(add(end,mul(d,trim)),mul(or,r.offset)),d);
 const d1=length(sub(before,parking)),d2=Math.max(.15,alignment<-.97?Math.PI*Math.max(r.offset,trim):length(sub(before,after))+.1),d3=Math.max(.1,length(sub(target,after))),total=d1+d2+d3,travel=u*total;
 if(travel<=d1&&d1>EPS)return connector(parking,before,travel/d1);
 if(travel<d1+d2){const q=clamp((travel-d1)/d2,0,1);
  if(alignment<-.999)return ellipseTurn({center:sub(end,mul(arrive,trim)),d:arrive,r:ar,lateral:r.offset,longitudinal:trim},q);
  if(1+alignment>EPS){const control=add(end,mul(add(ar,or),r.offset/(1+alignment)));if(dot(sub(control,before),arrive)>EPS&&dot(sub(after,control),d)>EPS)return curvePose([before,control,after],q)}
  const h=Math.max(EPS,trim*.42);return cubicPose([before,add(before,mul(arrive,h)),sub(after,mul(d,h)),after],q);
 }
 // Already in the correct outgoing lane, continue as normal rather than
 // rotating the stopped car or cutting through a building footprint.
 return lanePose(r,trim+(targetTravel-trim)*clamp((travel-d1-d2)/d3,0,1));
}
/** `distance` is forward-centreline progress, including during `back` travel.
 * Use `back:false` for an already-reversed path. Optional fixed parking slots
 * are shared by arriving, standing and departing cars. When terminalTurn is
 * true, no-slot ends are shortened by the turning radius; trafficTurnPose
 * bridges the arrival and departure lanes with exactly matching endpoints. */
export function trafficVisualPose(prepared,distance,{back=false,homeParking=null,destinationParking=null,terminalTurn=false}={}){
 if(!prepared?.length||!finite(distance))return null;
 const r=back?prepared.reverse:prepared.forward,travel=clamp(back?prepared.length-distance:distance,0,r.length),startPark=back?destinationParking:homeParking,endPark=back?homeParking:destinationParking;
 const validPark=p=>point(p)&&finite(p.angle);
 const startTurn=terminalTurn&&!validPark(startPark),endTurn=terminalTurn&&!validPark(endPark);
 const startInset=startTurn?endInset(r,true):0,endTrim=endTurn?endInset(r,false):0;
 const along=startInset+travel/r.length*(r.length-startInset-endTrim);
 const startSpan=validPark(startPark)?maneuverSpan(r,startPark,true):0,endSpan=validPark(endPark)?maneuverSpan(r,endPark,false):0;
 if(startSpan>0&&travel<startSpan){const targetTravel=startInset+startSpan/r.length*(r.length-startInset-endTrim);return departureFromParking(r,startPark,targetTravel,travel/startSpan)}
 if(endSpan>0&&travel>r.length-endSpan){const beginTravel=startInset+(r.length-endSpan)/r.length*(r.length-startInset-endTrim);return connector(lanePose(r,beginTravel),endPark,(travel-r.length+endSpan)/endSpan)}
 return lanePose(r,along);
}
export function trafficParkedPose(prepared,{end='destination',parking=null,turnProgress=null,terminalTurn=false}={}){
 if(point(parking)&&finite(parking.angle))return {...parking,visible:true};
 if(terminalTurn||finite(turnProgress))return trafficTurnPose(prepared,{end,progress:finite(turnProgress)?turnProgress:0});
 // No validated separate parking bay: leave the car visible and stopped in
 // the arriving lane at the final valid point, never fake off-road access.
 return trafficVisualPose(prepared,end==='home'?0:prepared?.length,{back:end==='home'});
}

function closestOnSegment(p,a,b){const v=sub(b,a),u=clamp(dot(sub(p,a),v)/(dot(v,v)||1),0,1);return length(sub(p,add(a,mul(v,u))))}
function orient(a,b,c){return cross(sub(b,a),sub(c,a))}
function intersects(a,b,c,d){const x=orient(a,b,c),y=orient(a,b,d),z=orient(c,d,a),w=orient(c,d,b);return ((x>EPS&&y< -EPS)||(x< -EPS&&y>EPS))&&((z>EPS&&w< -EPS)||(z< -EPS&&w>EPS))||Math.abs(x)<=EPS&&closestOnSegment(c,a,b)<=EPS||Math.abs(y)<=EPS&&closestOnSegment(d,a,b)<=EPS||Math.abs(z)<=EPS&&closestOnSegment(a,c,d)<=EPS||Math.abs(w)<=EPS&&closestOnSegment(b,c,d)<=EPS}
function segmentDistance(a,b,c,d){if(intersects(a,b,c,d))return 0;return Math.min(closestOnSegment(a,c,d),closestOnSegment(b,c,d),closestOnSegment(c,a,b),closestOnSegment(d,a,b))}
function obb(p,w,l){const d={x:Math.sin(p.angle),z:Math.cos(p.angle)},r=right(d),a=mul(r,w/2),b=mul(d,l/2);return [add(add(p,a),b),add(sub(p,a),b),sub(sub(p,a),b),add(sub(p,b),a)]}
function insideConvex(p,poly){let sign=0;for(let i=0;i<poly.length;i++){const v=orient(poly[i],poly[(i+1)%poly.length],p);if(Math.abs(v)<=EPS)continue;const s=Math.sign(v);if(sign&&s!==sign)return false;sign=s}return true}
function segmentPolygonDistance(a,b,poly){if(insideConvex(a,poly)||insideConvex(b,poly))return 0;let best=Infinity;for(let i=0;i<poly.length;i++)best=Math.min(best,segmentDistance(a,b,poly[i],poly[(i+1)%poly.length]));return best}
function overlapPoly(a,b){for(const poly of [a,b])for(let i=0;i<poly.length;i++){const n=right(unit(sub(poly[(i+1)%poly.length],poly[i]))),p=a.map(q=>dot(q,n)),q=b.map(q=>dot(q,n));if(Math.max(...p)<=Math.min(...q)+EPS||Math.max(...q)<=Math.min(...p)+EPS)return false}return true}
function rectPoly(r){return [{x:r.minX,z:r.minZ},{x:r.maxX,z:r.minZ},{x:r.maxX,z:r.maxZ},{x:r.minX,z:r.maxZ}]}
const validRect=r=>r&&[r.minX,r.maxX,r.minZ,r.maxZ].every(finite)&&r.minX<=r.maxX&&r.minZ<=r.maxZ;
function parkingRoads(prepared,segments,halfWidth){
 const result=prepared.forward.segments.map(s=>({a:s.a,b:s.b,halfWidth}));
 for(const s of segments||[]){if(!point(s?.a)||!point(s?.b)||length(sub(s.a,s.b))<EPS)continue;let h=finite(s.halfWidth)?s.halfWidth:finite(s.width)?s.width/2:finite(s.roadWidth)?s.roadWidth/2:halfWidth;if(h>=0)result.push({a:s.a,b:s.b,halfWidth:h})}
 return result;
}
// A bay just beyond a gate is valid only alongside a verified continuation
// of the same road; never invent a strip into a disconnected vacant area.
function continuationLength(s,roads){const intervals=[];for(const r of roads){const a=sub(r.a,s.b),b=sub(r.b,s.b);if(Math.abs(cross(a,s.d))>1e-4||Math.abs(cross(b,s.d))>1e-4)continue;const lo=Math.min(dot(a,s.d),dot(b,s.d)),hi=Math.max(dot(a,s.d),dot(b,s.d));if(hi>EPS)intervals.push([lo,hi])}intervals.sort((a,b)=>a[0]-b[0]);let end=0;for(const [lo,hi] of intervals){if(lo>end+1e-4)break;end=Math.max(end,hi)}return end;}
/** Find a deterministic, parallel curb-side parking slot whose entire car
 * footprint clears all provided road strips and all known building/parked
 * car footprints. Pass complete local road and occupied-space information for
 * a reliable result. Returns null if no valid slot was found (keep visible in
 * the arriving lane instead). No saved road or building geometry is changed. */
export function findParkingPose(prepared,{end='destination',segments=[],blocked=[],occupied=[],preferred=null,slot=0,roadHalfWidth=1.125,carWidth=.8,carLength=1.56,clearance=.10,allowOtherSide=false}={}){
 if(!prepared?.length||!['home','destination'].includes(end)||![roadHalfWidth,carWidth,carLength,clearance].every(finite)||roadHalfWidth<0||carWidth<=0||carLength<=0||clearance<0)return null;
 const route=endArrival(prepared,end),s=route.segments.at(-1),roads=parkingRoads(prepared,segments,roadHalfWidth),obstacles=(blocked||[]).filter(validRect).map(rectPoly);
 for(const p of occupied||[]){if(validRect(p))obstacles.push(rectPoly(p));else if(point(p)&&finite(p.angle))obstacles.push(obb(p,(p.carWidth||carWidth)+clearance,(p.carLength||carLength)+clearance))}
 const preferredSide=point(preferred)?(dot(sub(preferred,s.b),s.r)>=0?1:-1):1,sides=allowOtherSide?[preferredSide,-preferredSide]:[1];
 const setbacks=[],run=terminalRun(route,false),maxSetback=Math.min(run-.18,route.length*.44-.18);
 // A car may straddle the gate's longitudinal coordinate when its *whole*
 // footprint clears every road/building/parked vehicle. This is common on
 // the compact core where gate nodes are only 1m apart.
 for(let d=.30;d<=maxSetback+EPS;d+=.60)setbacks.push(d);
 const forward=Math.min(1.95,continuationLength(s,roads)-.12,route.length*.44-.18);
 for(let d=.45;d<=forward+EPS;d+=.60)setbacks.push(-d);
 if(!setbacks.length)return null;
 setbacks.sort((a,b)=>Math.abs(a)-Math.abs(b)||b-a);
 // Start with a near-gate candidate, while preserving a deterministic
 // preference for residents that share the same destination.
 const shift=Math.abs(Math.floor(slot)||0)%Math.min(3,setbacks.length);setbacks.push(...setbacks.splice(0,shift));
 for(const side of sides)for(const setback of setbacks)for(const extra of [0,.28,.56]){
  const lateral=roadHalfWidth+carWidth/2+clearance+.05+extra;
  const center=add(sub(s.b,mul(s.d,setback)),mul(s.r,lateral*side)),candidate={...center,angle:yaw(s.d),visible:true,setback,side,carWidth,carLength,end,endpoint:{...s.b},arrivalDirection:{...s.d}};const poly=obb(candidate,carWidth+clearance,carLength+clearance);
  if(roads.some(r=>segmentPolygonDistance(r.a,r.b,poly)<r.halfWidth+clearance*.40))continue;
  if(obstacles.some(q=>overlapPoly(poly,q)))continue;
  return candidate;
 }
 return null;
}

// Render-only footprint checks; they never change the logical traffic state.
export function trafficFootprintsOverlap(a,b,{carWidth=.8,carLength=1.56,clearance=.02}={}){
 if(!point(a)||!point(b)||!finite(a.angle)||!finite(b.angle))return false;
 return overlapPoly(obb(a,(a.carWidth||carWidth)+clearance,(a.carLength||carLength)+clearance),
  obb(b,(b.carWidth||carWidth)+clearance,(b.carLength||carLength)+clearance));
}
export function isParkingPoseValid(candidate,{segments=[],blocked=[],occupied=[],roadHalfWidth=1.125,carWidth=.8,carLength=1.56,clearance=.10}={}){
 if(!point(candidate)||!finite(candidate.angle))return false;
 const roads=segments.filter(s=>point(s?.a)&&point(s?.b)&&length(sub(s.b,s.a))>EPS)
  .map(s=>({...s,halfWidth:finite(s.halfWidth)?s.halfWidth:finite(s.width)?s.width/2:roadHalfWidth}));
 if(!roads.length)return false;
 const poly=obb(candidate,carWidth+clearance,carLength+clearance);
 // A retained slot must still be adjacent to surviving carriageway, and its
 // entire footprint must clear every road, lot and previously reserved bay.
 if(!roads.some(r=>closestOnSegment(candidate,r.a,r.b)<=r.halfWidth+carWidth+1.0))return false;
 if(roads.some(r=>segmentPolygonDistance(r.a,r.b,poly)<r.halfWidth+clearance*.40))return false;
 if((blocked||[]).filter(validRect).some(r=>overlapPoly(poly,rectPoly(r))))return false;
 return !(occupied||[]).some(p=>validRect(p)?overlapPoly(poly,rectPoly(p)):trafficFootprintsOverlap(candidate,p,{carWidth,carLength,clearance}));
}
