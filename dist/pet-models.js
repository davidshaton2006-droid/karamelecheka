import * as T from './vendor/three.module.js';
const templates=new Map(),textureVariants=new Map();
async function load(kind){
 const [buffer,img]=await Promise.all([fetch('./models/'+kind+'.mesh?v=025').then(r=>{if(!r.ok)throw Error('model '+r.status);return r.arrayBuffer()}),new Promise((resolve,reject)=>{let i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src='./models/'+kind+'.jpg?v=025'})]);
 let d=new DataView(buffer);if(d.getUint32(0,false)!==0x4b524d32)throw Error('Model signature');let n=d.getUint32(4,true),m=d.getUint32(8,true);if(n>60000||m>300000)throw Error('Model size');let off=12,p=new Float32Array(n*3),norm=new Float32Array(n*3),uv=new Float32Array(n*2),idx=new Uint16Array(m);
 for(let i=0;i<p.length;i++,off+=2)p[i]=d.getInt16(off,true)/8192;
 for(let i=0;i<norm.length;i++,off++)norm[i]=d.getInt8(off)/127;
 for(let i=0;i<uv.length;i++,off+=2)uv[i]=d.getUint16(off,true)/65535;
 for(let i=0;i<idx.length;i++,off+=2)idx[i]=d.getUint16(off,true);
 if(off!==buffer.byteLength)throw Error('Model buffer incomplete');
 templates.set(kind,{p,norm,uv,idx,img});
}
export const modelsReady=Promise.allSettled([load('kitten'),load('puppy')]);
function coloredTexture(kind,coat,img){const key=kind+'|'+coat;if(textureVariants.has(key))return textureVariants.get(key);
 let cvs=document.createElement('canvas');cvs.width=img.width;cvs.height=img.height;let c=cvs.getContext('2d',{willReadFrequently:true});c.drawImage(img,0,0);
 if(!['Карамельный','Рыжий','Пятнистый'].includes(coat)){let d=c.getImageData(0,0,cvs.width,cvs.height),a=d.data;for(let i=0;i<a.length;i+=4){let r=a[i],g=a[i+1],b=a[i+2],max=Math.max(r,g,b),min=Math.min(r,g,b);
 // Preserve eye, nose, pink details and cream markings rather than tinting the entire model.
 if(r>g*1.10&&g>b*.96&&g>42&&b<r*.93&&g>r*.46){let l=.2126*r+.7152*g+.0722*b;if(coat==='Белый'){a[i]=Math.min(255,l*.42+147);a[i+1]=Math.min(255,l*.42+143);a[i+2]=Math.min(255,l*.42+138)}else if(coat==='Чёрный'){a[i]=l*.35+13;a[i+1]=l*.35+12;a[i+2]=l*.38+12}else if(coat==='Серый'){a[i]=l*.72+22;a[i+1]=l*.75+24;a[i+2]=l*.79+25}else if(coat==='Шоколадный'){a[i]=l*.74+18;a[i+1]=l*.52+15;a[i+2]=l*.36+12}}}c.putImageData(d,0,0)}
 let map=new T.CanvasTexture(cvs);map.colorSpace=T.SRGBColorSpace;map.flipY=false;map.anisotropy=4;let data=c.getImageData(0,0,cvs.width,cvs.height);map.userData.pixelData=data;textureVariants.set(key,map);return map}
function cloneMesh(p){let kind=p.species==='cat'?'kitten':'puppy',t=templates.get(kind);if(!t)return null;let geo=new T.BufferGeometry(),rest=t.p.slice();geo.setAttribute('position',new T.BufferAttribute(rest.slice(),3).setUsage(T.DynamicDrawUsage));geo.setAttribute('normal',new T.BufferAttribute(t.norm,3));geo.setAttribute('uv',new T.BufferAttribute(t.uv,2));geo.setIndex(new T.BufferAttribute(t.idx,1));let material=new T.MeshStandardMaterial({map:coloredTexture(kind,p.coat,t.img),color:'#ffffff',roughness:.72,metalness:0});let mesh=new T.Mesh(geo,material);mesh.castShadow=true;mesh.receiveShadow=true;geo.computeBoundingSphere();mesh.userData.rest=rest;return mesh}
export function detailedAnimal(p){let m=cloneMesh(p);if(!m)return null;let g=new T.Group(),body=new T.Group(),head=new T.Group(),tail=new T.Group();g.add(body);body.add(head,tail,m);let size=p.age<1?.90:1;g.scale.setScalar(size);
 if(p.breed==='Мейн-кун')g.scale.set(size*1.13,size*1.10,size*1.12);if(p.breed==='Такса')g.scale.set(size*.90,size*.83,size*1.14);if(p.breed==='Шпиц')g.scale.setScalar(size*.82);if(p.breed==='Британская')g.scale.set(size*1.10,size*.94,size);
 if(p.outfit&&p.outfit!=='Без одежды'){let c=p.outfit==='Мятный шарф'?'#86b7a3':p.outfit==='Розовый бант'?'#d889a4':'#e5ad53';let collar=new T.Mesh(new T.TorusGeometry(.35,.035,10,26),new T.MeshStandardMaterial({color:c,roughness:.75}));collar.rotation.x=Math.PI/2;collar.position.set(0,.71,.18);body.add(collar);let bow=new T.Group();bow.position.set(0,.78,.56);for(let i of [-1,1]){let n=new T.Mesh(new T.SphereGeometry(1,14,9),new T.MeshStandardMaterial({color:c,roughness:.68}));n.scale.set(.14,.08,.05);n.position.x=i*.13;bow.add(n)}body.add(bow)}
 g.userData={pet:p.id,body,head,tail,legs:[],eyes:[],detail:m,kind:p.species,rest:m.userData.rest,lastDeform:0};return g}
export function animateDetail(g,time,mode,active,walking,now){let u=g.userData,m=u.detail;if(!m||now-u.lastDeform<45)return;u.lastDeform=now;let pos=m.geometry.attributes.position,rest=u.rest,arr=pos.array,headAngle=(active&&['feed','water'].includes(mode)?-.10+Math.sin(time*8)*.04:active&&mode==='pet'?.10:Math.sin(time*1.5)*.045),yaw=Math.sin(time*1.7)*.035,tailAngle=Math.sin(time*(active?6:2.6))*.11,walk=walking?Math.sin(time*9)*.055:0;
 for(let i=0;i<arr.length;i+=3){let x=rest[i],y=rest[i+1],z=rest[i+2],hx=0,hy=0,hz=0,w=Math.max(0,Math.min(1,(y-.65)/.45))*Math.max(0,Math.min(1,(z+.17)/.35));let py=y-.92,pz=z-.20;hx=(z-.20)*yaw*w;hy=-pz*headAngle*w;hz=py*headAngle*w-x*yaw*w;
 let tw=u.kind==='cat'?Math.max(0,Math.min(1,(-z-.25)/.35))*Math.max(0,Math.min(1,(y-.22)/.8)):Math.max(0,Math.min(1,(-z-.31)/.3));hx+=tw*tailAngle;let foot=Math.max(0,1-y/.38);hz+=foot*walk*(x<0?-1:1);hy+=foot*Math.abs(walk)*(x<0?.85:.45);arr[i]=x+hx;arr[i+1]=y+hy;arr[i+2]=z+hz}
 pos.needsUpdate=true;
}
