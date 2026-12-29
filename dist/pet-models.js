import * as T from './vendor/three.module.js';
import {makePetRig,initialPose,registerPetReaction,updatePetPose,deformPet,updateCareCoverage} from './pet-animation.js?v=060';
const templates=new Map(),textureVariants=new Map();
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const phaseFor=id=>{let h=2166136261;for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0)%1000/113};

async function load(kind){
 const [buffer,img]=await Promise.all([fetch('./models/'+kind+'.mesh?v=025').then(r=>{if(!r.ok)throw Error('model '+r.status);return r.arrayBuffer()}),new Promise((resolve,reject)=>{let i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src='./models/'+kind+'.jpg?v=025'})]);
 let d=new DataView(buffer);if(d.getUint32(0,false)!==0x4b524d32)throw Error('Model signature');let n=d.getUint32(4,true),m=d.getUint32(8,true);if(n>60000||m>300000)throw Error('Model size');let off=12,p=new Float32Array(n*3),norm=new Float32Array(n*3),uv=new Float32Array(n*2),idx=new Uint16Array(m);
 for(let i=0;i<p.length;i++,off+=2)p[i]=d.getInt16(off,true)/8192;
 for(let i=0;i<norm.length;i++,off++)norm[i]=d.getInt8(off)/127;
 for(let i=0;i<norm.length;i+=3){const inv=1/(Math.hypot(norm[i],norm[i+1],norm[i+2])||1);norm[i]*=inv;norm[i+1]*=inv;norm[i+2]*=inv}
 for(let i=0;i<uv.length;i++,off+=2)uv[i]=d.getUint16(off,true)/65535;
 for(let i=0;i<idx.length;i++,off+=2)idx[i]=d.getUint16(off,true);
 if(off!==buffer.byteLength)throw Error('Model buffer incomplete');
 // Gently soften the oversized toy-like head silhouette without replacing
 // or separating the original connected mesh. The neck blend prevents seams.
 const cat=kind==='kitten',nx=cat?.83:.87,ny=cat?.86:.89,nz=cat?.89:.92,py=cat?.83:.84,pz=cat?.27:.21;
 for(let i=0;i<p.length;i+=3){
  const x=p[i],y=p[i+1],z=p[i+2],a=Math.abs(x);
  let weight=smooth(cat?.11:.03,cat?.41:.39,z)*smooth(.56,cat?.88:.93,y);
  if(!cat)weight=Math.max(weight,smooth(.40,.70,a)*smooth(.58,.93,y)*smooth(-.2,.22,z));
  const sx=1+(nx-1)*weight,sy=1+(ny-1)*weight,sz=1+(nz-1)*weight;
  p[i]=x*sx;p[i+1]=py+(y-py)*sy;p[i+2]=pz+(z-pz)*sz;
  // A longer back/haunch balances the smaller head without changing floor height.
  if(z<-.08){const elongation=smooth(.08,.65,-z)*.075;p[i+2]-=elongation;}
  const inv=1/(Math.hypot(norm[i]/sx,norm[i+1]/sy,norm[i+2]/sz)||1);norm[i]=norm[i]/sx*inv;norm[i+1]=norm[i+1]/sy*inv;norm[i+2]=norm[i+2]/sz*inv;
 }
 templates.set(kind,{p,norm,uv,idx,img,rig:makePetRig(p,kind==='kitten'?'cat':'dog')});
}
export const modelsReady=Promise.allSettled([load('kitten'),load('puppy')]);

// Keep original hand-painted features and shading. Add a fine, low-contrast
// directional coat grain only to fur-colored pixels (not eyes/nose/ear lining),
// so texture detail remains visible in both WebGL and the software renderer.
const noise=(x,y)=>{let v=(Math.imul(x,374761393)+Math.imul(y,668265263))|0;v=Math.imul(v^(v>>>13),1274126177);return ((v^(v>>>16))>>>0)/4294967295-.5};
const field=(x,y)=>{const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b;return noise(a,b)*(1-u)*(1-v)+noise(a+1,b)*u*(1-v)+noise(a,b+1)*(1-u)*v+noise(a+1,b+1)*u*v};
function coloredTexture(kind,coat,img){
 const key=kind+'|'+coat;if(textureVariants.has(key))return textureVariants.get(key);
 const cv=document.createElement('canvas');cv.width=img.width;cv.height=img.height;
 const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
 const d=ctx.getImageData(0,0,cv.width,cv.height),a=d.data,w=cv.width;
 for(let i=0;i<a.length;i+=4){
  const r=a[i],g=a[i+1],b=a[i+2],l=.2126*r+.7152*g+.0722*b,max=Math.max(r,g,b);
  const warm=smooth(2,20,r-b)*smooth(30,75,l)*smooth(-5,9,g-b);
  const red=smooth(.19,.42,(r-g)/(max||1));
  const mask=warm*(1-red);
  const px=i/4,x=px%w,y=Math.floor(px/w);
  // A subdued iris rim preserves the original pupil and painted catchlights.
  // Atlas positions are measured from the shipped, unchanged CC0 diffuse maps.
  if(l<91){
   const eyes=kind==='kitten'?[[62,251,37],[93,916,35]]:[[170,277,29],[924,168,31]];
   for(const [cx,cy,radius] of eyes){
    const distance=Math.hypot((x-cx)/radius,(y-cy)/radius);
    const tint=smooth(.40,.66,distance)*(1-smooth(.89,1.04,distance))*(1-smooth(62,91,l));
    if(tint>0){const strength=tint*.62,iris=kind==='kitten'?[61,77,43]:[75,51,30];a[i]=r+(iris[0]-r)*strength;a[i+1]=g+(iris[1]-g)*strength;a[i+2]=b+(iris[2]-b)*strength;break;}
   }
  }
  if(mask<.025)continue;
  // Longitudinal streaks plus a softer low-frequency highlight. Deterministic
  // integer hash keeps the original texture stable across rebuilds/variants.
  const grain=field(x*.82+field(x/28,y/23)*2.5,y*.20)*13+field(x*.19,y*.075)*7+field(x/27,y/35)*4;
  let rr=r,gg=g,bb=b;
  if(coat==='Белый'){rr=l*.40+145;gg=l*.40+142;bb=l*.40+136}
  else if(coat==='Чёрный'){rr=l*.36+17;gg=l*.36+19;bb=l*.37+23}
  else if(coat==='Серый'){rr=l*.72+22;gg=l*.75+25;bb=l*.78+30}
  else if(coat==='Шоколадный'){rr=l*.57+4;gg=l*.43+7;bb=l*.35+11}
  else if(coat==='Рыжий'){rr=r*1.04+5;gg=g*.91;bb=b*.84}
  // Preserve the diffuse highlight (already baked in the original CC0 texture).
  a[i]=clamp(r+(rr-r)*mask+grain*mask,0,255);
  a[i+1]=clamp(g+(gg-g)*mask+grain*.83*mask,0,255);
  a[i+2]=clamp(b+(bb-b)*mask+grain*.65*mask,0,255);
 }
 ctx.putImageData(d,0,0);
 const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;map.flipY=false;map.anisotropy=4;map.userData.pixelData=d;
 textureVariants.set(key,map);return map;
}
function cloneMesh(p){
 const kind=p.species==='cat'?'kitten':'puppy',t=templates.get(kind);if(!t)return null;
 const geo=new T.BufferGeometry();
 geo.setAttribute('color',new T.BufferAttribute(new Float32Array(t.p.length).fill(1),3).setUsage(T.DynamicDrawUsage));
 geo.setAttribute('position',new T.BufferAttribute(t.p.slice(),3).setUsage(T.DynamicDrawUsage));
 geo.setAttribute('normal',new T.BufferAttribute(t.norm.slice(),3).setUsage(T.DynamicDrawUsage));
 geo.setAttribute('uv',new T.BufferAttribute(t.uv,2));geo.setIndex(new T.BufferAttribute(t.idx,1));
 const material=new T.MeshStandardMaterial({vertexColors:true,map:coloredTexture(kind,p.coat,t.img),color:'#ffffff',roughness:.98,metalness:0,envMapIntensity:.35});
 material.userData.petOwned=true;
 const mesh=new T.Mesh(geo,material);mesh.castShadow=true;mesh.receiveShadow=true;
 geo.computeBoundingSphere();geo.boundingSphere.radius+=.35;
 mesh.userData.rest=t.p;mesh.userData.bindNormals=t.norm;mesh.userData.rig=t.rig;
 return mesh;
}
function localTube(parent,points,radius,material){
 const curve=new T.CatmullRomCurve3(points.map(x=>new T.Vector3(...x)));
 const m=new T.Mesh(new T.TubeGeometry(curve,6,radius,4,false),material);m.castShadow=false;m.receiveShadow=false;parent.add(m);return m;
}
function whiskers(head,pivot,coat){
 const material=new T.MeshStandardMaterial({color:coat==='Белый'?'#9b9187':coat==='Чёрный'?'#d4c9b6':'#ead9c2',roughness:1,metalness:0});
 material.userData.petOwned=true;
 // Six short, tapered-looking vibrissae rooted at the muzzle; the head node
 // rotates with the same neck joint as the weighted CC0 mesh.
 for(const side of [-1,1])for(let n=0;n<3;n++){
  const y=.831+n*.028,endY=.78+n*.080;
  localTube(head,[[side*.139-pivot[0],y-pivot[1],.756-pivot[2]],[side*.254-pivot[0],(y+endY)*.5-pivot[1],.786-pivot[2]],[side*(.40+n*.023)-pivot[0],endY-pivot[1],.748-pivot[2]]],.0037-n*.00045,material);
 }
}
function accessory(body,head,p,pivot){
 if(!p.outfit||p.outfit==='Без одежды')return;
 const c=p.outfit==='Мятный шарф'?'#86b7a3':p.outfit==='Розовый бант'?'#ce91a4':'#c6a05d';
 const material=new T.MeshStandardMaterial({color:c,roughness:.83,metalness:0});material.userData.petOwned=true;
 const collar=new T.Mesh(new T.TorusGeometry(p.species==='cat'?.27:.34,.026,8,24),material);
 collar.rotation.x=Math.PI/2;collar.position.set(0,p.species==='cat'?.68:.75,p.species==='cat'?.21:.12);collar.scale.set(1,.8,1);body.add(collar);
 const bow=new T.Group();bow.position.set(0,.72-pivot[1],.51-pivot[2]);
 for(let i of [-1,1]){const n=new T.Mesh(new T.SphereGeometry(1,10,7),material);n.scale.set(.105,.066,.032);n.position.x=i*.083;bow.add(n)}
 head.add(bow);
}
function foamCluster(){
 const sphere=new T.SphereGeometry(1,7,5),p=[],n=[],idx=[];
 for(const [x,y,z,s] of [[0,0,0,.77],[.66,.12,.15,.48],[-.53,.05,.31,.43],[.11,.32,-.52,.38]]){
  const off=p.length/3,pos=sphere.attributes.position,norm=sphere.attributes.normal;
  for(let i=0;i<pos.count;i++){p.push(pos.getX(i)*s+x,pos.getY(i)*s+y,pos.getZ(i)*s+z);n.push(norm.getX(i),norm.getY(i),norm.getZ(i))}
  for(const j of sphere.index.array)idx.push(off+j);
 }
 sphere.dispose();const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('normal',new T.Float32BufferAttribute(n,3));geo.setIndex(idx);return geo;
}
function makeCareEffects(body,head,pivot,kind,rest,normals){
 const kitten=kind==='cat',foam=[],drops=[];
 const foamMaterial=new T.MeshStandardMaterial({color:'#fffdf2',roughness:.88,metalness:0});foamMaterial.userData.petOwned=true;
 const dropMaterial=new T.MeshStandardMaterial({color:'#b9e5e9',roughness:.42,metalness:0,transparent:true,opacity:.75});dropMaterial.userData.petOwned=true;
 // Small clusters sit on the back/shoulders, not above the pet. Geometry
 // exists once per actor, visibility toggles without per-frame allocation.
 const face=kitten?[[.13,1.25,.737],[-.03,1.30,.72],[-.23,1.23,.73]]:[[.12,1.53,.74],[-.04,1.58,.72],[-.25,1.51,.71]];
 const chest=kitten?[[.18,.52,.65],[-.19,.47,.59]]:[[.17,.52,.53],[-.20,.50,.53]];
 const anchors=[...face.map(v=>[...v,1]),...chest.map(v=>[...v,0]),[-.20,.76,-.22,0],[.17,.77,-.21,0],[-.04,.83,-.35,0],[-.27,.64,-.01,0],[.26,.65,.02,0],[0,.88,.07,0],[-.16,.83,.13,0],[.15,.84,.12,0],[-.16,.78,-.44,0],[.12,.78,-.48,0]];
 for(let i=0;i<anchors.length;i++){
  const [x,y,z,faceAnchor]=anchors[i];
  const m=new T.Mesh(foamCluster(),foamMaterial);
  // Anchor each cluster to the closest actual bind-surface vertex after the
  // proportion adjustment, rather than floating at an old hardcoded radius.
  let nearest=0,distance=Infinity;
  for(let v=0;v<rest.length;v+=3){const d=(rest[v]-x)**2+(rest[v+1]-y)**2+(rest[v+2]-z)**2;if(d<distance){distance=d;nearest=v}}
  const normal=new T.Vector3(normals[nearest],normals[nearest+1],normals[nearest+2]).normalize();
  const loc=new T.Vector3(rest[nearest],rest[nearest+1],rest[nearest+2]).addScaledVector(normal,.012);
  m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),normal);
  if(faceAnchor){m.position.copy(loc).sub(new T.Vector3(...pivot));head.add(m)}
  else{m.position.copy(loc);body.add(m)}
  m.visible=false;m.castShadow=false;m.userData.careZone=z>.37?0:z<-.23?2:1;m.userData.careRank=foam.filter(q=>q.userData.careZone===m.userData.careZone).length;foam.push(m);
 }
 for(let i=0;i<5;i++){
  const m=new T.Mesh(new T.SphereGeometry(1,7,5),dropMaterial);m.visible=false;m.castShadow=false;body.add(m);drops.push(m);
 }
 return {foam,drops,amount:0,amounts:[0,0,0],wet:0,lastPulse:-Infinity,wasWashing:false};
}
export function detailedAnimal(p){
 const m=cloneMesh(p);if(!m)return null;
 const g=new T.Group(),body=new T.Group(),head=new T.Group(),tail=new T.Group();
 const pivot=m.userData.rig.landmarks.neck;head.position.set(...pivot);body.add(m,head,tail);g.add(body);
 let size=p.age<1?.90:1;g.scale.setScalar(size);
 // Keep the original connected silhouettes; breed proportions are local and
 // conservative, avoiding stretched faces or floating contact points.
 if(p.breed==='Мейн-кун')g.scale.set(size*1.13,size*1.10,size*1.12);
 if(p.breed==='Такса')g.scale.set(size*.90,size*.83,size*1.14);
 if(p.breed==='Шпиц')g.scale.setScalar(size*.82);
 if(p.breed==='Британская')g.scale.set(size*1.10,size*.94,size);
 if(p.species==='cat')whiskers(head,pivot,p.coat);
 accessory(body,head,p,pivot);
 const care=makeCareEffects(body,head,pivot,p.species,m.userData.rest,m.userData.bindNormals);
 g.userData={pet:p.id,body,head,tail,legs:[],eyes:[],detail:m,kind:p.species,rest:m.userData.rest,bindNormals:m.userData.bindNormals,rig:m.userData.rig,phase:phaseFor(p.id),pose:initialPose(),reaction:null,care,lastDeform:-Infinity,lastPose:null,feetMoving:false};
 return g;
}

// World.play calls this for the active pet. Repeated gesture samples strengthen
// a reaction but retain its continuous start time rather than restarting it.
export function reactPet(g,mode,now=performance.now(),strength=1,careInfo){
 const u=g?.userData;if(!u?.detail)return false;
 u.reaction=registerPetReaction(u.reaction,mode,now,Number.isFinite(careInfo?.strength)?careInfo.strength:strength,careInfo);
 if(Array.isArray(careInfo?.local)&&careInfo.local.length===3&&careInfo.local.every(Number.isFinite))u.care.contact=careInfo.local.slice();
 updateCareCoverage(u.care,mode,now,careInfo);
 return true;
}
function effectsPose(u,time,now,dt){
 const c=u.care,active=u.reaction&&now<u.reaction.end,rinse=active&&['wet','rinse'].includes(u.reaction.mode);


 const p=u.pose;
 c.foam.forEach((m,i)=>{
  const progress=clamp(c.amounts[m.userData.careZone]*1.5-m.userData.careRank*.16);
  m.visible=progress>.025;
  if(m.visible){const s=(.065+(i%3)*.016)*Math.sqrt(progress);m.scale.set(s*(1.15+.04*Math.sin(time*5+i)),s*.73,s*1.12)}
 });
 c.drops.forEach((m,i)=>{
  const t=(time*2.7+i*.23)%1;
  m.visible=!!rinse&&t<.83;
  if(m.visible){const side=i%2?1:-1,r=.18+t*.33;const contact=c.contact||[0,.96,.15];m.position.set(contact[0]+side*r*.45,Math.max(.16,contact[1]+.10-t*.78),contact[2]+Math.sin(i*2.4)*.20);m.scale.set(.025*(1-t*.35),.069*(1-t*.25),.025*(1-t*.35))}
 });
 // A washed coat darkens softly and regains its matte finish as it dries.
 if(!c.coatDirty)return;
 c.coatDirty=false;
 const [head,body,rear]=c.moisture,colors=u.detail.geometry.attributes.color;
 // Blend at the same boundaries as the ray test, using undeformed positions.
 for(let i=0;i<colors.count;i++){
  const z=u.rest[i*3+2];
  const wet=body+(head-body)*clamp((z-.29)/.16)+(rear-body)*clamp((-.15-z)/.16);
  colors.setXYZ(i,1-wet*.34,1-wet*.31,1-wet*.27);
 }
 colors.needsUpdate=true;
 u.detail.material.roughness=.98-c.wet*.24;
}
export function animateDetail(g,time,mode,active,walking,now){
 const u=g?.userData,m=u?.detail;if(!m)return false;
 const dt=u.lastPose===null?.033:clamp((now-u.lastPose)/1000,.001,.12);u.lastPose=now;
 const pose=updatePetPose(u.pose,{time,now,dt,mode,active,walking,phase:u.phase,kind:u.kind,reaction:u.reaction,foam:u.care.amount,wet:u.care.wet});
 u.body.position.y=Math.max(0,pose.bob);u.body.position.x=pose.lean;u.body.rotation.z=pose.bodyTilt;
 u.body.scale.set(1+(pose.breath-1)*.45,pose.breath,1+(pose.breath-1)*.25);
 effectsPose(u,time,now,dt);
 // Weighted joints share the same poses in both renderers. Only the sparse
 // animated vertices are rewritten; idle pets avoid paw writes entirely.
 const busy=walking||active||u.reaction&&now<u.reaction.end||pose.gait>.02||pose.paw>.02;
 const interval=busy?40:76;
 if(now-u.lastDeform<interval)return true;
 u.lastDeform=now;
 const pos=m.geometry.attributes.position,norm=m.geometry.attributes.normal;
 const movingFeet=pose.gait>.006||pose.paw>.006,resetFeet=u.feetMoving&&!movingFeet;
 deformPet(u.rig,u.rest,u.bindNormals,pos.array,norm.array,pose,time,u.phase,movingFeet,resetFeet);
 u.feetMoving=movingFeet;pos.needsUpdate=true;norm.needsUpdate=true;
 u.head.rotation.set(pose.pitch,pose.yaw,pose.roll);
 return true;
}
