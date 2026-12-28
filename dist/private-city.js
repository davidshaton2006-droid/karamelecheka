import * as T from './vendor/three.module.js';

// The shipped district is an optimized, merged game scene in a proprietary
// encrypted resource format. No source model, textures, or export UI is shipped.
let current=null, pending=null;
const allowed=new Set(['home','home2','shop','vet','hotel','park']);
function decodeCity(buffer){if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<16||buffer.byteLength>36*1024*1024)throw Error('Размер файла города не поддерживается.');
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
 for(let i=0;i<n*3;i++,offset++)colors[i]=linear[d.getUint8(offset)];
 for(let i=0;i<count;i++,offset+=4){let a=d.getUint32(offset,true);if(a>=n)throw Error('Некорректная геометрия города.');indices[i]=a}
 let bounds=new T.Box3().setFromBufferAttribute(new T.BufferAttribute(positions,3));if(bounds.getSize(new T.Vector3()).length()>100)throw Error('Неверный масштаб города.');
 return {positions,normals,colors,indices,landmarks,bounds,meta:{name:typeof meta.name==='string'?meta.name.slice(0,80):'Карамельный город',triangles:count/3,bytes:buffer.byteLength}}
}
export function hasPrivateCity(){return !!current}
export function getPrivateInfo(){return current?.meta||null}
export function makePrivateCity(){if(!current)return null;let geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(current.positions,3));geo.setAttribute('normal',new T.BufferAttribute(current.normals,3));geo.setAttribute('color',new T.BufferAttribute(current.colors,3));geo.setIndex(new T.BufferAttribute(current.indices,1));let badNormals=0;for(let i=0;i<current.normals.length;i+=3)if(Math.hypot(current.normals[i],current.normals[i+1],current.normals[i+2])<.15)badNormals++;if(badNormals>current.normals.length/90)geo.computeVertexNormals();else geo.setAttribute('normal',new T.BufferAttribute(current.normals,3));geo.computeBoundingBox();geo.computeBoundingSphere();let m=new T.Mesh(geo,new T.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.94,metalness:0,side:T.DoubleSide,flatShading:false}));m.castShadow=false;m.receiveShadow=true;m.userData.privateCity=true;return {mesh:m,landmarks:current.landmarks,bounds:current.bounds.clone(),meta:current.meta}}
// Encryption discourages direct reuse; browser-side rendering is not DRM.
const packKey='3b9fb67720db98d5a9e314eabc53fcd704776e8ad1f8e86fc5d9269cddd91446';
export async function loadBuiltInCity(){
 if(current)return true;
 if(pending)return pending;
 pending=(async()=>{
  try{
   const parts=await Promise.all(['world-data/district-0.pack?v=029', 'world-data/district-1.pack?v=029', 'world-data/district-2.pack?v=029', 'world-data/district-3.pack?v=029', 'world-data/district-4.pack?v=029', 'world-data/district-5.pack?v=029', 'world-data/district-6.pack?v=029'].map(async path=>{const r=await fetch('./'+path);if(!r.ok)throw Error('City asset: '+r.status);return new Uint8Array(await r.arrayBuffer())}));
   const payload=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){payload.set(p,at);at+=p.length}
   if(payload.length<28||payload.length>8*1024*1024)throw Error('Invalid city asset');
   const bytes=Uint8Array.from(packKey.match(/../g),x=>parseInt(x,16));
   const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);
   const compressed=await crypto.subtle.decrypt({name:'AES-GCM',iv:payload.slice(0,12)},key,payload.slice(12));
   const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
   const buffer=await new Response(stream).arrayBuffer();
   current=decodeCity(buffer);return true;
  }catch(error){console.warn('Город временно недоступен:',error.message);return false}
  finally{pending=null}
 })();
 return pending;
}
