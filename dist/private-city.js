import * as T from './vendor/three.module.js';

// The shipped district is an optimized, merged game scene in a proprietary
// encrypted resource format. No source model, textures, or export UI is shipped.
let current=null, pending=null, cityMaterial=null;
const MAX_DECODE_BYTES=36*1024*1024;
const allowed=new Set(['home','home2','shop','vet','hotel','park']);
// Preserve every valid quantized source normal. The merged source contains
// opposing face windings; a global computeVertexNormals() cancels many normals
// (including previously valid ones) and darkens otherwise unchanged surfaces.
// Only missing normals get area-weighted incident-face estimates, oriented to
// a valid neighboring normal where available or to their largest incident
// face otherwise. No position, color, index or source asset changes here.
function repairMissingNormals(positions,normals,indices){
 const count=positions.length/3,missing=new Int32Array(count);missing.fill(-1);let bad=0;
 for(let i=0;i<count;i++)if(Math.hypot(normals[3*i],normals[3*i+1],normals[3*i+2])<.15)missing[i]=bad++;
 if(!bad)return {repairedNormals:0,degenerateOnlyNormals:0};
 const reference=new Float64Array(bad*3),area=new Float64Array(bad),anchored=new Uint8Array(bad),sum=new Float64Array(bad*3);
 // Visit only faces incident on a missing normal; valid source values remain untouched.
 function faces(visit){for(let i=0;i<indices.length;i+=3){
  const ia=indices[i],ib=indices[i+1],ic=indices[i+2],a=missing[ia],b=missing[ib],c=missing[ic];
  if(a<0&&b<0&&c<0)continue;
  const p=ia*3,q=ib*3,r=ic*3,ux=positions[q]-positions[p],uy=positions[q+1]-positions[p+1],uz=positions[q+2]-positions[p+2],vx=positions[r]-positions[p],vy=positions[r+1]-positions[p+1],vz=positions[r+2]-positions[p+2];
  const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx,weight=Math.hypot(x,y,z);
  if(weight>1e-8)visit(a,b,c,p,q,r,x,y,z,weight);
 }}
 faces((a,b,c,p,q,r,x,y,z,weight)=>{
  const nx=(a<0?normals[p]:0)+(b<0?normals[q]:0)+(c<0?normals[r]:0),ny=(a<0?normals[p+1]:0)+(b<0?normals[q+1]:0)+(c<0?normals[r+1]:0),nz=(a<0?normals[p+2]:0)+(b<0?normals[q+2]:0)+(c<0?normals[r+2]:0);
  const alignment=x*nx+y*ny+z*nz,hasAnchor=Math.abs(alignment)>weight*Math.hypot(nx,ny,nz)*.05;
  if(hasAnchor&&alignment<0){x=-x;y=-y;z=-z;}
  for(const k of [a,b,c])if(k>=0&&((hasAnchor&&!anchored[k])||(hasAnchor===!!anchored[k]&&weight>area[k]))){const j=k*3;reference[j]=x;reference[j+1]=y;reference[j+2]=z;area[k]=weight;anchored[k]=hasAnchor?1:0;}
 });
 faces((a,b,c,p,q,r,x,y,z)=>{
  for(const k of [a,b,c])if(k>=0){const j=k*3,dir=(x*reference[j]+y*reference[j+1]+z*reference[j+2])<0?-1:1;sum[j]+=x*dir;sum[j+1]+=y*dir;sum[j+2]+=z*dir;}
 });
 let degenerateOnlyNormals=0;
 for(let i=0;i<count;i++){const k=missing[i];if(k<0)continue;const j=k*3,p=i*3,len=Math.hypot(sum[j],sum[j+1],sum[j+2]);
  if(len>1e-12){normals[p]=sum[j]/len;normals[p+1]=sum[j+1]/len;normals[p+2]=sum[j+2]/len;}
  else if(area[k]>0){normals[p]=reference[j]/area[k];normals[p+1]=reference[j+1]/area[k];normals[p+2]=reference[j+2]/area[k];}
  else {normals[p]=0;normals[p+1]=1;normals[p+2]=0;degenerateOnlyNormals++;}
 }
 return {repairedNormals:bad,degenerateOnlyNormals};
}
// Build an optional render index from the exact authored triangles. A zero-area
// triangle covers no surface. Two coincident triangles with identical colors at
// the same three vertices describe the same flat surface; retain one, preferring
// the winding whose face normal agrees with the preserved/repaired normals.
// Different color variants are NOT merged: their intended material is unknown.
// The authenticated source index remains untouched in current.indices.
function prepareRenderIndices(positions,normals,colorKeys,indices){
 const n=positions.length/3,keys=new Float64Array(n);
 // Quantized signed int16 positions fit losslessly into a 48-bit JS integer.
 for(let i=0;i<n;i++){const j=i*3;keys[i]=(positions[j]*1024+32768)*4294967296+(positions[j+1]*1024+32768)*65536+positions[j+2]*1024+32768;}
 const keep=new Uint8Array(indices.length/3),seen=new Map();
 let droppedDegenerateTriangles=0,droppedDuplicateTriangles=0,ambiguousCoincidentTriangles=0,representativeReplacements=0;
 const face=(offset)=>{const a=indices[offset]*3,b=indices[offset+1]*3,c=indices[offset+2]*3,ux=positions[b]-positions[a],uy=positions[b+1]-positions[a+1],uz=positions[b+2]-positions[a+2],vx=positions[c]-positions[a],vy=positions[c+1]-positions[a+1],vz=positions[c+2]-positions[a+2];return [uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx,a,b,c];};
 const score=(offset)=>{const [x,y,z,a,b,c]=face(offset),nx=normals[a]+normals[b]+normals[c],ny=normals[a+1]+normals[b+1]+normals[c+1],nz=normals[a+2]+normals[b+2]+normals[c+2],denominator=Math.hypot(x,y,z)*Math.hypot(nx,ny,nz);return denominator?(x*nx+y*ny+z*nz)/denominator:0;};
 for(let i=0;i<indices.length;i+=3){
  let a=indices[i],b=indices[i+1],c=indices[i+2];
  const p=a*3,q=b*3,r=c*3,ux=positions[q]-positions[p],uy=positions[q+1]-positions[p+1],uz=positions[q+2]-positions[p+2],vx=positions[r]-positions[p],vy=positions[r+1]-positions[p+1],vz=positions[r+2]-positions[p+2];
  if(uy*vz-uz*vy===0&&uz*vx-ux*vz===0&&ux*vy-uy*vx===0){droppedDegenerateTriangles++;continue;}
  let tmp;if(keys[a]>keys[b]){tmp=a;a=b;b=tmp;}if(keys[b]>keys[c]){tmp=b;b=c;c=tmp;}if(keys[a]>keys[b]){tmp=a;a=b;b=tmp;}
  const surface=keys[a]+':'+keys[b]+':'+keys[c],ca=colorKeys[a],cb=colorKeys[b],cc=colorKeys[c];
  let variant=seen.get(surface),first=variant,previous=null;
  while(variant){if(variant.ca===ca&&variant.cb===cb&&variant.cc===cc)break;previous=variant;variant=variant.next;}
  if(!variant){
   if(first)ambiguousCoincidentTriangles++;
   variant={ca,cb,cc,offset:i,next:null};if(previous)previous.next=variant;else seen.set(surface,variant);keep[i/3]=1;
  }else{
   droppedDuplicateTriangles++;
   if(score(i)>score(variant.offset)+1e-6){keep[variant.offset/3]=0;keep[i/3]=1;variant.offset=i;representativeReplacements++;}
  }
 }
 const renderTriangles=keep.length-droppedDegenerateTriangles-droppedDuplicateTriangles,renderIndices=new Uint32Array(renderTriangles*3);let at=0;
 for(let i=0;i<keep.length;i++)if(keep[i]){const source=i*3;renderIndices[at++]=indices[source];renderIndices[at++]=indices[source+1];renderIndices[at++]=indices[source+2];}
 return {renderIndices,renderTriangles,droppedDegenerateTriangles,droppedDuplicateTriangles,ambiguousCoincidentTriangles,representativeReplacements};
}
function decodeCity(buffer){if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<16||buffer.byteLength>MAX_DECODE_BYTES)throw Error('Размер файла города не поддерживается.');
 let d=new DataView(buffer);if(d.getUint32(0,false)!==0x4b524331)throw Error('Некорректный ресурс города.');
 let metaN=d.getUint32(4,true),n=d.getUint32(8,true),count=d.getUint32(12,true),offset=16;
 if(metaN>65536||n<3||n>700000||count<3||count>660000||count%3!==0||offset+metaN+n*12+count*4!==buffer.byteLength)throw Error('Файл города повреждён или слишком тяжёлый.');
 let meta;try{meta=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,offset,metaN)))}catch{throw Error('Не удалось прочитать карту города.')}
 if(meta.version!==1||!Array.isArray(meta.landmarks)||meta.landmarks.length>30)throw Error('Версия города несовместима.');
 let landmarks=meta.landmarks.filter(x=>x&&allowed.has(x.action)&&typeof x.label==='string'&&x.label.length<=48&&Array.isArray(x.position)&&x.position.length===3&&x.position.every(v=>Number.isFinite(v)&&Math.abs(v)<32)).map(x=>({action:x.action,label:x.label,position:x.position}));
 if(![...allowed].every(action=>landmarks.some(l=>l.action===action)))throw Error('В карте нет всех шести игровых мест.');
 offset+=metaN;let positions=new Float32Array(n*3),normals=new Float32Array(n*3),colors=new Float32Array(n*3),indices=new Uint32Array(count),linear=new Float32Array(256);for(let i=0;i<256;i++){let x=i/255;linear[i]=x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4)}
 for(let i=0;i<n*3;i++,offset+=2)positions[i]=d.getInt16(offset,true)/1024;
 for(let i=0;i<n*3;i+=3,offset+=3){let x=d.getInt8(offset)/127,y=d.getInt8(offset+1)/127,z=d.getInt8(offset+2)/127,len=Math.hypot(x,y,z);if(len>.15){normals[i]=x/len;normals[i+1]=y/len;normals[i+2]=z/len}else{normals[i]=0;normals[i+1]=0;normals[i+2]=0}}
 const colorKeys=new Uint32Array(n);for(let i=0;i<n;i++,offset+=3){const r=d.getUint8(offset),g=d.getUint8(offset+1),b=d.getUint8(offset+2);colors[i*3]=linear[r];colors[i*3+1]=linear[g];colors[i*3+2]=linear[b];colorKeys[i]=(r<<16)|(g<<8)|b;}
 for(let i=0;i<count;i++,offset+=4){let a=d.getUint32(offset,true);if(a>=n)throw Error('Некорректная геометрия города.');indices[i]=a}
 let bounds=new T.Box3().setFromBufferAttribute(new T.BufferAttribute(positions,3));if(bounds.getSize(new T.Vector3()).length()>100)throw Error('Неверный масштаб города.');
 const repair=repairMissingNormals(positions,normals,indices),{renderIndices,...clean}=prepareRenderIndices(positions,normals,colorKeys,indices),center=bounds.getCenter(new T.Vector3());let radiusSq=0;
 for(let i=0;i<positions.length;i+=3){const x=positions[i]-center.x,y=positions[i+1]-center.y,z=positions[i+2]-center.z;radiusSq=Math.max(radiusSq,x*x+y*y+z*z);}
 const sphere=new T.Sphere(center,Math.sqrt(radiusSq));
 return {positions,normals,colors,indices,renderIndices,landmarks,bounds,sphere,meta:{name:typeof meta.name==='string'?meta.name.slice(0,80):'Карамельный город',vertices:n,triangles:count/3,bytes:buffer.byteLength,...repair,...clean}}
}
export function hasPrivateCity(){return !!current}
export function getPrivateInfo(){return current?{...current.meta}:null}
export function makePrivateCity(){
 if(!current)return null;
 // Scene instances may be disposed repeatedly; immutable CPU arrays and bounds
 // stay prepared, while per-instance geometry can release its GPU buffers.
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.BufferAttribute(current.positions,3));
 geo.setAttribute('normal',new T.BufferAttribute(current.normals,3));
 geo.setAttribute('color',new T.BufferAttribute(current.colors,3));
 geo.setIndex(new T.BufferAttribute(current.renderIndices,1));
 geo.boundingBox=current.bounds.clone();geo.boundingSphere=current.sphere.clone();
 // All city instances intentionally share one unchanged material; do not
 // allocate a new shader/material on every entry into the district.
 cityMaterial??=new T.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.94,metalness:0,side:T.DoubleSide,flatShading:false});
 const mesh=new T.Mesh(geo,cityMaterial);mesh.castShadow=false;mesh.receiveShadow=true;mesh.userData.privateCity=true;
 return {mesh,landmarks:current.landmarks.map(l=>({...l,position:l.position.slice()})),bounds:current.bounds.clone(),meta:{...current.meta}};
}
// Encryption discourages direct reuse; browser-side rendering is not DRM.
const packKey='3b9fb67720db98d5a9e314eabc53fcd704776e8ad1f8e86fc5d9269cddd91446';
// The original binary asset revision is intentionally independent of the app
// shell revision. All seven existing encrypted fragments remain unchanged.
const PART_SIZES=[200000,200000,200000,200000,200000,200000,81626];
async function fetchCore(reload){
 const results=await Promise.allSettled(PART_SIZES.map(async(size,index)=>{
  const path='./world-data/district-'+index+'.pack?v=029';
  const response=await fetch(path,{cache:reload?'reload':'default'});
  if(!response.ok)throw Error('City asset: '+response.status);
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.byteLength!==size)throw Error('Повреждён фрагмент города № '+index);
  return bytes;
 }));
 const failure=results.find(result=>result.status==='rejected');if(failure)throw failure.reason;
 const parts=results.map(result=>result.value),payload=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));
 let at=0;for(const p of parts){payload.set(p,at);at+=p.length;}
 if(payload.length<28||payload.length>8*1024*1024)throw Error('Invalid city asset');
 const bytes=Uint8Array.from(packKey.match(/../g),x=>parseInt(x,16));
 const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);
 const compressed=await crypto.subtle.decrypt({name:'AES-GCM',iv:payload.subarray(0,12)},key,payload.subarray(12));
 const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
 const reader=stream.getReader(),chunks=[];let decodedBytes=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;decodedBytes+=value.byteLength;if(decodedBytes>MAX_DECODE_BYTES){await reader.cancel();throw Error('Город превышает допустимый размер.');}chunks.push(value);}}
 finally{reader.releaseLock();}
 const decoded=new Uint8Array(decodedBytes);let offset=0;for(const chunk of chunks){decoded.set(chunk,offset);offset+=chunk.byteLength;}
 return decodeCity(decoded.buffer);
}
export async function loadBuiltInCity(){
 if(current)return true;
 if(pending)return pending;
 if(!globalThis.crypto?.subtle||typeof DecompressionStream!=='function'){
  console.warn('Город временно недоступен: браузер не поддерживает распаковку ресурса.');return false;
 }
 pending=(async()=>{
  try{
   try{current=await fetchCore(false);}
   catch{current=await fetchCore(true);} // one bounded cache-repair attempt
   return true;
  }catch(error){console.warn('Город временно недоступен:',error.message);return false;}
  finally{pending=null;}
 })();
 return pending;
}
