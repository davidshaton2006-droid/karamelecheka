import * as T from './vendor/three.module.js';

// Personal maps are imported from the user's Files app and persisted only on that
// device. We never transmit, fetch remotely or put their model data in a cache.
const DB='karamelecheka-private-assets',STORE='local',KEY='city-v1';
let current=null;
function openDb(){return new Promise((resolve,reject)=>{let r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE)};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function dbGet(){let db=await openDb();return new Promise((resolve,reject)=>{let t=db.transaction(STORE,'readonly'),r=t.objectStore(STORE).get(KEY);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);t.oncomplete=()=>db.close()})}
async function dbPut(buffer){let db=await openDb();return new Promise((resolve,reject)=>{let t=db.transaction(STORE,'readwrite');if(buffer)t.objectStore(STORE).put(buffer,KEY);else t.objectStore(STORE).delete(KEY);t.oncomplete=()=>{db.close();resolve()};t.onerror=()=>{db.close();reject(t.error)};t.onabort=()=>{db.close();reject(t.error||Error('Хранилище недоступно'))}})}
const allowed=new Set(['home','home2','shop','vet','hotel','park']);
export function decodeCity(buffer){if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<16||buffer.byteLength>36*1024*1024)throw Error('Размер файла города не поддерживается.');
 let d=new DataView(buffer);if(d.getUint32(0,false)!==0x4b524331)throw Error('Нужен подготовленный файл .karcity.');
 let metaN=d.getUint32(4,true),n=d.getUint32(8,true),count=d.getUint32(12,true),offset=16;
 if(metaN>65536||n<3||n>700000||count<3||count>660000||count%3!==0||offset+metaN+n*12+count*4!==buffer.byteLength)throw Error('Файл города повреждён или слишком тяжёлый.');
 let meta;try{meta=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,offset,metaN)))}catch{throw Error('Не удалось прочитать карту города.')}
 if(meta.version!==1||!Array.isArray(meta.landmarks)||meta.landmarks.length>30)throw Error('Версия города несовместима.');
 let landmarks=meta.landmarks.filter(x=>x&&allowed.has(x.action)&&typeof x.label==='string'&&x.label.length<=48&&Array.isArray(x.position)&&x.position.length===3&&x.position.every(v=>Number.isFinite(v)&&Math.abs(v)<32)).map(x=>({action:x.action,label:x.label,position:x.position}));
 if(![...allowed].every(action=>landmarks.some(l=>l.action===action)))throw Error('В карте нет всех шести игровых мест.');
 offset+=metaN;let positions=new Float32Array(n*3),normals=new Float32Array(n*3),colors=new Float32Array(n*3),indices=new Uint32Array(count),linear=new Float32Array(256);for(let i=0;i<256;i++){let x=i/255;linear[i]=x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4)}
 for(let i=0;i<n*3;i++,offset+=2)positions[i]=d.getInt16(offset,true)/1024;
 for(let i=0;i<n*3;i++,offset++)normals[i]=d.getInt8(offset)/127;
 for(let i=0;i<n*3;i++,offset++)colors[i]=linear[d.getUint8(offset)];
 for(let i=0;i<count;i++,offset+=4){let a=d.getUint32(offset,true);if(a>=n)throw Error('Некорректная геометрия города.');indices[i]=a}
 let bounds=new T.Box3().setFromBufferAttribute(new T.BufferAttribute(positions,3));if(bounds.getSize(new T.Vector3()).length()>100)throw Error('Неверный масштаб города.');
 return {positions,normals,colors,indices,landmarks,bounds,meta:{name:typeof meta.name==='string'?meta.name.slice(0,80):'Личный город',triangles:count/3,bytes:buffer.byteLength}}
}
export function hasPrivateCity(){return !!current}
export function getPrivateInfo(){return current?.meta||null}
export function makePrivateCity(){if(!current)return null;let geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(current.positions,3));geo.setAttribute('normal',new T.BufferAttribute(current.normals,3));geo.setAttribute('color',new T.BufferAttribute(current.colors,3));geo.setIndex(new T.BufferAttribute(current.indices,1));geo.computeBoundingSphere();let m=new T.Mesh(geo,new T.MeshStandardMaterial({color:'#fff',vertexColors:true,roughness:.88,metalness:0}));m.castShadow=true;m.receiveShadow=true;m.userData.privateCity=true;return {mesh:m,landmarks:current.landmarks,bounds:current.bounds.clone(),meta:current.meta}}
export async function restorePrivateCity(){try{let buffer=await dbGet();if(buffer instanceof ArrayBuffer){current=decodeCity(buffer);return true}}catch(e){console.warn('Личный город не загружен:',e.message)}return false}
export async function installPrivateCity(file){if(!file||file.size>36*1024*1024)throw Error('Выбери подготовленный файл города .karcity до 36 МБ.');let buffer=await file.arrayBuffer(),parsed=decodeCity(buffer);await dbPut(buffer);current=parsed;return parsed.meta}
export async function removePrivateCity(){await dbPut(null);current=null}
