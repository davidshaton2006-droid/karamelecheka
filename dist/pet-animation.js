// Procedural articulated rig for the original CC0 static pet meshes.
// Regions are measured in the packed meshes' bind coordinates. A weighted
// neck/head, ear, tail and four paw joints avoid rigid block rotations/seams.
// Pure JS deformation lets the software fallback render exactly the same pose.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const TAU=Math.PI*2;
const mixPose=(p,target,k)=>{for(const key of Object.keys(target))p[key]=lerp(p[key]??target[key],target[key],k);return p};

export const LANDMARKS={
 cat:{neck:[0,.83,.27],ear:[.34,1.22,.34],eye:[.227,.975,.732],eyeRadius:[.17,.145,.17],tail:[0,.60,-.48],front:[.19,.51,.21],rear:[.29,.52,-.30]},
 dog:{neck:[0,.84,.21],ear:[.49,1.24,.20],eye:[.219,1.197,.745],eyeRadius:[.17,.145,.19],tail:[0,.62,-.51],front:[.28,.53,.23],rear:[.25,.52,-.33]}
};

// Build once per template. Sparse moving-region lists skip the static torso.
// Upper joints update at 12.5 Hz idle / 20-25 Hz active; feet only while
// transitioning into/out of a gait or a care pose.
export function makePetRig(positions,kind){
 const k=LANDMARKS[kind],cat=kind==='cat',head=[],tail=[],legs=[[],[],[],[]];
 for(let i=0;i<positions.length;i+=3){
  const x=positions[i],y=positions[i+1],z=positions[i+2],a=Math.abs(x),side=x<0?-1:1;
  let hw=smooth(cat?.11:.03,cat?.41:.39,z)*smooth(cat?.56:.56,cat?.88:.93,y);
  if(!cat)hw=Math.max(hw,smooth(.40,.70,a)*smooth(.58,.93,y)*smooth(-.2,.22,z));
  const tw=(1-smooth(cat?.13:.16,cat?.27:.34,a))*Math.max(smooth(.78,1.22,y)*smooth(.19,.46,-z),smooth(.55,.78,-z)*smooth(.32,.68,y));
  if(hw>.004&&hw>=tw){
   const ew=cat?smooth(.22,.40,a)*smooth(1.12,1.37,y)*smooth(.04,.21,z):smooth(.43,.72,a)*smooth(.54,.86,y);
   const ex=(a-k.eye[0])/k.eyeRadius[0],ey=(y-k.eye[1])/k.eyeRadius[1],ez=(z-k.eye[2])/k.eyeRadius[2];
   const bw=1-smooth(.52,1,Math.sqrt(ex*ex+ey*ey+ez*ez));
   head.push(i,hw,ew,side,bw);continue;
  }
  if(tw>.004){tail.push(i,tw);continue;}
  const front=z>=0,leg=(front?0:2)+(side>0?1:0),pz=front?k.front[2]:k.rear[2];
  const lw=(1-smooth(.18,.58,y))*smooth(.055,.15,a)*(1-smooth(.31,.55,Math.abs(z-pz)));
  if(lw>.004)legs[leg].push(i,lw);
 }
 return {landmarks:k,head:new Float32Array(head),tail:new Float32Array(tail),legs:legs.map(v=>new Float32Array(v)),count:positions.length/3,affected:head.length/5+tail.length/2+legs.reduce((s,v)=>s+v.length/2,0)};
}

export function initialPose(){return {pitch:0,yaw:0,roll:0,ears:0,earTwitch:0,tailYaw:0,tailRoll:0,blink:0,bob:0,lean:0,bodyTilt:0,breath:1,gait:0,paw:0,wet:0}}

const durations={touch:950,pet:1250,brush:1050,wet:1020,wash:1020,rinse:1000,dry:950,feed:1050,water:1050,train:1250,ball:1650,sleep:2200,happy:1500};
export function registerPetReaction(previous,mode,now,strength=1,info=null){
 const same=previous?.mode===mode&&now-previous.last<450;
 const local=Array.isArray(info?.local)&&info.local.length===3&&info.local.every(Number.isFinite)?info.local.slice():same?previous.local:null;
 const direction=info?.direction&&Number.isFinite(info.direction.x)&&Number.isFinite(info.direction.y)?{x:clamp(info.direction.x,-1,1),y:clamp(info.direction.y,-1,1)}:same?previous.direction:null;
 return {mode,start:same?previous.start:now,last:now,end:now+(durations[mode]||850),amp:clamp(Number.isFinite(strength)?strength:1,.15,1),local,region:typeof info?.region==='string'?info.region:same?previous.region:null,direction}
}

// Deterministic pet-specific rhythms prevent a room of pets all blinking or
// wagging at once. Exponential easing makes every pose transition continuous.
export function updatePetPose(previous,{time,now,dt,mode,active,walking,phase=0,kind='cat',reaction=null,foam=0,wet=0}){
 const cat=kind==='cat',pulse=reaction&&now<reaction.end?reaction:null,implicit=active&&(!reaction||mode!==reaction.mode),action=pulse?.mode||(implicit?mode:'');
 const power=pulse?pulse.amp*(1-smooth(0,(durations[action]||850),now-pulse.last)):implicit?.82:0;
 const t=time+phase,life=t*1.52;
 const blinkCycle=((t+2.2)%4.7+4.7)%4.7;
 const blinkIdle=Math.max(0,1-Math.abs(blinkCycle-.18)/.12);
 const earCycle=((t+1.1)%6.1+6.1)%6.1;
 const earTwitch=Math.max(0,1-Math.abs(earCycle-.27)/.19)*Math.sin(t*26)*.20;
 const target={pitch:Math.sin(life)*.035,yaw:Math.sin(t*.73)*.055,roll:Math.sin(t*.47)*.035,ears:Math.sin(t*1.7)*.035,earTwitch,tailYaw:Math.sin(t*2.35)*.13,tailRoll:Math.sin(t*1.65)*.14,blink:blinkIdle,bob:.004+(.006*(1+Math.sin(t*2.2))),lean:0,bodyTilt:0,breath:1+Math.sin(t*2.25)*.008,gait:walking?1:0,paw:0,wet};
 const a=power,contact=pulse?.local,side=contact?clamp(contact[0]*2.8,-1,1):.3,stroke=pulse?.direction,headContact=pulse?.region==='head'||contact&&contact[2]>.22;
 if(walking){
  target.pitch+=Math.sin(t*13.8)*.026;target.yaw*=.32;target.roll*=.38;target.tailRoll+=Math.sin(t*6.9)*.13;target.bob+=.012+Math.abs(Math.sin(t*13.8))*.022;target.breath=1+Math.sin(t*5)*.004;
 }
 if(action==='pet'||action==='touch'){
  target.pitch-=a*(headContact?.25:.17);target.roll+=a*(side*.18+Math.sin(t*2.1)*.06);target.yaw+=a*(side*.17+(stroke?.x||0)*.055);target.lean+=a*side*.055;target.bodyTilt+=a*side*.043;target.blink=Math.max(blinkIdle,a*(headContact?.88:.65));target.tailRoll+=a*Math.sin(t*4.2)*.16;target.ears-=a*.06;
 }else if(action==='brush'){
  target.pitch-=a*.10;target.roll+=a*(side*.12+Math.sin(t*2.5)*.045);target.lean+=a*(side*.04+(stroke?.x||0)*.016);target.blink=Math.max(blinkIdle,a*.48);target.tailRoll+=a*Math.sin(t*4.2)*.17;
 }else if(action==='dry'){
  const rub=.45+.55*a,back=contact&&contact[2]<-.23;
  const pressure=a/rub;
  target.blink=Math.max(blinkIdle,pressure*(headContact?.93:.42));
  target.ears-=pressure*(headContact?.18:.05);
  target.roll+=pressure*(side*.13+(stroke?.x||0)*.09);
  target.pitch-=pressure*(headContact?.16:.06);
  target.lean+=pressure*side*.045;
  target.bodyTilt+=pressure*(stroke?.x||0)*.045;
  target.tailYaw+=pressure*Math.sin(t*(cat?5:9))*(back?.36:.14);
 }else if(action==='wet'||action==='wash'||action==='rinse'){
  target.pitch+=a*.10;target.yaw+=a*(side*.09+Math.sin(t*(action!=='wash'?16:6))* (action!=='wash'?.15:.06));
  target.roll+=a*Math.sin(t*9)*.055;target.ears-=a*.26;target.earTwitch+=a*Math.sin(t*15)*.10;target.blink=Math.max(blinkIdle,a*.76);target.bodyTilt+=a*Math.sin(t*9)*.023;target.bob-=a*.022;target.breath-=a*.055;target.tailRoll+=a*Math.sin(t*7.5)*.16;
 }else if(action==='feed'||action==='water'){
  target.pitch+=a*(action==='water'?.48:.42)+a*Math.sin(t*(action==='water'?11:8))*.045;target.yaw*=.25;target.blink=Math.max(blinkIdle,a*.25);target.bob-=a*.022;target.tailYaw*=.65;
 }else if(action==='train'){
  target.pitch-=a*.11;target.roll+=a*.08;target.paw=a*.8;target.ears+=a*.10;target.tailRoll+=a*Math.sin(t*7)*.18;
 }else if(action==='ball'){
  target.pitch+=a*.09;target.bob+=a*Math.abs(Math.sin(t*8))*.14;target.gait=Math.max(target.gait,a*.8);target.tailYaw+=a*Math.sin(t*8)*.26;target.tailRoll+=a*Math.sin(t*6)*.18;
 }else if(action==='sleep'){
  target.pitch+=a*.21;target.bob-=a*.025;target.breath-=a*.17;target.lean+=a*.018;target.blink=Math.max(blinkIdle,a*.98);target.tailYaw*=1-a*.75;target.tailRoll*=1-a*.75;
 }else if(action==='happy'){
  target.pitch-=a*.19;target.roll+=a*.10*Math.sin(t*5);target.bob+=a*Math.abs(Math.sin(t*6.8))*.07;target.blink=Math.max(blinkIdle,a*.42);target.tailYaw+=a*Math.sin(t*(cat?6:10))*.36;target.tailRoll+=a*Math.sin(t*6)*.25;
 }
 // Fast blinks use a shorter time constant; the rest of the pose is relaxed.
 const p=previous||initialPose(),oldBlink=p.blink;
 mixPose(p,target,1-Math.exp(-Math.max(.001,dt)*12));
 p.blink=lerp(oldBlink,target.blink,1-Math.exp(-Math.max(.001,dt)*30));
 return p;
}

// Column-major XYZ Euler matrix matching Three.js Object3D.rotation order.
function rotation(x,y,z){
 const a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);
 return [c*e,a*f+b*e*d,b*f-a*e*d,-c*f,a*e-b*f*d,b*e+a*f*d,d,-b*c,a*c];
}
const transform=(m,x,y,z)=>[m[0]*x+m[3]*y+m[6]*z,m[1]*x+m[4]*y+m[7]*z,m[2]*x+m[5]*y+m[8]*z];
function blendJoint(m,pivot,x,y,z,w,out){
 const dx=x-pivot[0],dy=y-pivot[1],dz=z-pivot[2];
 out[0]=x+w*(m[0]*dx+m[3]*dy+m[6]*dz-dx);
 out[1]=y+w*(m[1]*dx+m[4]*dy+m[7]*dz-dy);
 out[2]=z+w*(m[2]*dx+m[5]*dy+m[8]*dz-dz);
}
function blendNormal(m,x,y,z,w,out){
 out[0]=x+w*(m[0]*x+m[3]*y+m[6]*z-x);
 out[1]=y+w*(m[1]*x+m[4]*y+m[7]*z-y);
 out[2]=z+w*(m[2]*x+m[5]*y+m[8]*z-z);
}
function writeNormal(arr,i,x,y,z){
 const inv=1/(Math.hypot(x,y,z)||1);arr[i]=x*inv;arr[i+1]=y*inv;arr[i+2]=z*inv;
}

export function deformPet(rig,rest,bindNormals,out,normals,pose,time,phase,legs=true,resetFeet=false){
 const k=rig.landmarks,head=rotation(pose.pitch,pose.yaw,pose.roll),tails=rotation(0,pose.tailYaw,pose.tailRoll);
 const ears=[rotation(-pose.ears,0,pose.ears+pose.earTwitch),rotation(-pose.ears,0,-pose.ears+pose.earTwitch*.7)];
 const ep=[[-k.ear[0],k.ear[1],k.ear[2]],[k.ear[0],k.ear[1],k.ear[2]]];
 let a=[0,0,0],n=[0,0,0];
 for(let j=0;j<rig.head.length;j+=5){
  const i=rig.head[j],w=rig.head[j+1],ew=rig.head[j+2],side=rig.head[j+3]<0?0:1,bw=rig.head[j+4];
  let x=rest[i],y=rest[i+1],z=rest[i+2],nx=bindNormals[i],ny=bindNormals[i+1],nz=bindNormals[i+2];
  if(bw>.001&&pose.blink>.001){y-=(y-k.eye[1])*bw*pose.blink*.93;z-=bw*pose.blink*.012;}
  if(ew>.001){blendJoint(ears[side],ep[side],x,y,z,ew,a);blendNormal(ears[side],nx,ny,nz,ew,n);[x,y,z]=a;[nx,ny,nz]=n;}
  blendJoint(head,k.neck,x,y,z,w,a);blendNormal(head,nx,ny,nz,w,n);
  out[i]=a[0];out[i+1]=a[1];out[i+2]=a[2];writeNormal(normals,i,n[0],n[1],n[2]);
 }
 for(let j=0;j<rig.tail.length;j+=2){
  const i=rig.tail[j],w=rig.tail[j+1];blendJoint(tails,k.tail,rest[i],rest[i+1],rest[i+2],w,a);blendNormal(tails,bindNormals[i],bindNormals[i+1],bindNormals[i+2],w,n);out[i]=a[0];out[i+1]=a[1];out[i+2]=a[2];writeNormal(normals,i,n[0],n[1],n[2]);
 }
 if(legs||resetFeet)for(let l=0;l<4;l++){
  const front=l<2,side=l%2?-1:1,base=front?k.front:k.rear,pivot=[base[0]*-side,base[1],base[2]],diagonal=(l===0||l===3)?0:Math.PI;
  const walkPhase=(time+phase)*12.2+[0,Math.PI,Math.PI*.5,Math.PI*1.5][l];
  const swing=resetFeet?0:Math.sin(walkPhase)*pose.gait*.31+(l===1?pose.paw*.35:0);
  const lift=resetFeet?0:Math.max(0,Math.cos(walkPhase))*pose.gait*.085+(l===1?pose.paw*.13:0);
  const matrix=rotation(swing,0,0),indices=rig.legs[l];
  for(let j=0;j<indices.length;j+=2){
   const i=indices[j],w=indices[j+1];blendJoint(matrix,pivot,rest[i],rest[i+1],rest[i+2],w,a);blendNormal(matrix,bindNormals[i],bindNormals[i+1],bindNormals[i+2],w,n);out[i]=a[0];out[i+1]=Math.max(0,a[1]+lift*w);out[i+2]=a[2];writeNormal(normals,i,n[0],n[1],n[2]);
  }
 }
 return head;
}

// The accepted touch zone supplies cumulative coverage. Wetting never creates
// suds; lather and rinse update only the contacted region, independently.
export function updateCareCoverage(c,mode,now,info){
 if(!['wet','wash','rinse','dry'].includes(mode))return c;
 const interval=clamp((now-c.lastPulse)/120,.20,1);

 const zone=info?.zone,coverage=info?.coverage;
 if(!Array.isArray(c.amounts))c.amounts=[c.amount||0,c.amount||0,c.amount||0];
 if(!c.moisture)c.moisture=[0,0,0];
 if(Number.isInteger(zone)&&zone>=0&&zone<3&&Number.isFinite(coverage)){
  c.moisture[zone]=mode==='dry'?1-clamp(coverage):mode==='wet'?clamp(coverage):1;
  c.wet=(c.moisture[0]+c.moisture[1]+c.moisture[2])/3;
  c.coatDirty=true;
 }
 if(mode==='wash'||mode==='rinse'){
  if(Number.isInteger(zone)&&zone>=0&&zone<3&&Number.isFinite(coverage))c.amounts[zone]=mode==='wash'?clamp(coverage):Math.min(c.amounts[zone],1-clamp(coverage));
  else c.amounts=c.amounts.map(n=>clamp(n+(mode==='wash'?.085:-.12)*interval));
 }
 c.amount=c.amounts.reduce((sum,n)=>sum+n,0)/3;
 if(mode==='wash')c.wasWashing=true;
 c.lastPulse=now;
 return c;
}
