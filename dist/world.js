import * as T from './vendor/three.module.js';
import {prepareUrbanMaterials,addCityFountain} from './urban-visual.js?v=080';
import {icon,actionIcon} from './icons.js?v=080';
import * as petModels from './pet-models.js?v=080';
const {detailedAnimal,animateDetail,reactPet}=petModels;
import {buildTownScene,buildParkScene,addStreetLife,designLayer} from './town-world.js?v=080';
const matCache=new Map(), sphereGeo=new T.SphereGeometry(1,32,24), boxGeo=new T.BoxGeometry(1,1,1), cylinderGeo=new T.CylinderGeometry(1,1,1,24);
const mat=(c,rough=.8)=>{let k=c+':'+rough;if(!matCache.has(k))matCache.set(k,new T.MeshStandardMaterial({color:c,roughness:rough}));return matCache.get(k)};
const put=(g,geo,c,x,y,z,sx,sy,sz)=>{let m=new T.Mesh(geo,mat(c));m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=false;m.receiveShadow=false;g.add(m);return m};
const box=(g,c,x,y,z,w,h,d)=>put(g,boxGeo,c,x,y,z,w,h,d);
const ell=(g,c,x,y,z,w,h,d)=>put(g,sphereGeo,c,x,y,z,w,h,d);
const cyl=(g,c,x,y,z,r,h,r2=r)=>{let m=put(g,cylinderGeo,c,x,y,z,r,h,r2);return m};
// A rounded solid with proper smooth normals, used throughout the furniture set.
const roundedGeo=(()=>{let shape=new T.Shape(),r=.14;shape.moveTo(-.5+r,-.5);shape.lineTo(.5-r,-.5);shape.quadraticCurveTo(.5,-.5,.5,-.5+r);shape.lineTo(.5,.5-r);shape.quadraticCurveTo(.5,.5,.5-r,.5);shape.lineTo(-.5+r,.5);shape.quadraticCurveTo(-.5,.5,-.5,.5-r);shape.lineTo(-.5,-.5+r);shape.quadraticCurveTo(-.5,-.5,-.5+r,-.5);let q=new T.ExtrudeGeometry(shape,{depth:.8,bevelEnabled:true,bevelThickness:.10,bevelSize:.08,bevelSegments:2,steps:1,curveSegments:4});q.center();q.computeVertexNormals();return q})();
const soft=(g,c,x,y,z,w,h,d)=>put(g,roundedGeo,c,x,y,z,w,h,d);
function ring(g,c,x,y,z,r,t=.025,sx=1,sz=1){let m=new T.Mesh(new T.TorusGeometry(r,t,8,36),mat(c));m.rotation.x=-Math.PI/2;m.position.set(x,y,z);m.scale.set(sx,sz,1);m.castShadow=true;g.add(m);return m}
function groupAt(g,x,y,z){let a=new T.Group();a.position.set(x,y,z);g.add(a);return a}
function clickable(g,key){g.userData.objectAction=key;return g}
function frame(g,x,y,z,w,h,c){soft(g,'#9b7955',x,y,z,w,h,.10);soft(g,'#f9f0d8',x,y,z+.065,w*.86,h*.86,.06);ell(g,c,x,y-.08,z+.11,w*.29,h*.22,.025);ell(g,'#b3c9b0',x+w*.15,y+h*.1,z+.11,w*.16,h*.16,.025)}
function table(g,x,z){let t=groupAt(g,x,0,z);for(let xx of [-.35,.35])for(let zz of [-.29,.29]){let leg=box(t,'#916b49',xx,.35,zz,.07,.63,.07);leg.rotation.z=xx*.10}soft(t,'#bd9467',0,.69,0,1.05,.14,.81);soft(t,'#a4b898',-.2,.81,0,.37,.09,.43);soft(t,'#e5c4a0',-.15,.89,0,.31,.06,.36);cyl(t,'#f2dfc0',.29,.88,-.04,.12,.27);ring(t,'#f2dfc0',.29,1.015,-.04,.1,.02);return t}
function lamp(g,x,z){let q=groupAt(g,x,0,z);cyl(q,'#a5855e',0,.075,0,.33,.15);cyl(q,'#a5855e',0,.95,0,.045,1.8);let shade=new T.Mesh(new T.CylinderGeometry(.31,.48,.53,24,1,true),mat('#f3d9a1'));shade.position.set(0,1.98,0);shade.castShadow=true;q.add(shade);ring(q,'#d7b575',0,1.70,0,.47,.02);let light=ell(q,'#fff2c6',0,1.82,0,.18,.18,.18);light.material=mat('#fff2c6');return q}
function toyBasket(g,x,z){const q=groupAt(g,x,0,z);soft(q,'#b1956b',0,.22,0,.84,.38,.65);soft(q,'#9e7f56',0,.40,0,.74,.06,.57);ring(q,'#dabb8d',0,.42,0,.39,.04,1,.77);ell(q,'#779d82',-.17,.48,0,.18,.2,.17);ell(q,'#ca8d78',.13,.49,.06,.19,.18,.17);ell(q,'#dbc189',0,.53,-.13,.16,.17,.15);return q}
function curtains(g,x,z){cyl(g,'#987450',x,3.04,z, .035,3.3).rotation.z=Math.PI/2;for(let side of [-1,1]){for(let i=0;i<5;i++){let px=x+side*(1.12+i*.07);soft(g,i%2?'#ff8b67':'#ffb380',px,2.1,z+.07,.11,1.78,.13)}soft(g,'#aa8c61',x+side*1.25,1.74,z+.19,.42,.09,.065)}}
function tube(g,points,c,r=.085){let curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));let m=new T.Mesh(new T.TubeGeometry(curve,24,r,8,false),mat(c));m.castShadow=true;g.add(m);return m}
function roof(g,c,x,y,z,w,d,h){let geo=new T.BufferGeometry();let a=w/2,b=d/2;let v=[-a,0,-b,a,0,-b,0,h,-b,-a,0,b,a,0,b,0,h,b];geo.setAttribute('position',new T.Float32BufferAttribute(v,3));geo.setIndex([0,2,1,3,4,5,0,3,5,0,5,2,1,2,5,1,5,4,0,1,4,0,4,3]);geo.computeVertexNormals();let m=put(g,geo,c,x,y,z,1,1,1);return m}
function ear(g,c,inside,x,y,z,flip){let shape=new T.Shape();shape.moveTo(-.25,-.08);shape.quadraticCurveTo(-.22,.19,-.1,.57);shape.quadraticCurveTo(-.06,.7,.04,.57);shape.lineTo(.31,-.08);shape.closePath();let geo=new T.ExtrudeGeometry(shape,{depth:.23,bevelEnabled:true,bevelThickness:.075,bevelSize:.06,bevelSegments:3,steps:1});let m=put(g,geo,c,x,y,z,.94,1,1);m.rotation.z=flip*.19;let inner=put(g,geo,inside,x,y+.035,z+.21,.58,.68,.22);inner.rotation.z=flip*.19;return m}
function shadow(g,x,z,sx,sz){let m=new T.Mesh(new T.CircleGeometry(1,36),new T.MeshBasicMaterial({color:0x59483c,transparent:true,opacity:.12,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.set(x,.20,z);m.scale.set(sx,sz,1);g.add(m)}
function contactShadow(g,x,z,y=.216){let q=groupAt(g,x,y,z);for(let i=0;i<5;i++){let rad=.85-i*.13,m=new T.Mesh(new T.CircleGeometry(1,36),new T.MeshBasicMaterial({color:'#3e4c3a',transparent:true,opacity:.035+i*.006,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.y=i*.001;m.scale.set(rad,rad*.66,1);q.add(m)}return q}
const coats={Карамельный:'#ca9760',Белый:'#f4ede0',Чёрный:'#535052',Рыжий:'#d58446',Серый:'#909ba0',Шоколадный:'#946749',Пятнистый:'#d3b39a'};
function animal(p){let detailed=detailedAnimal(p);if(detailed)return detailed;let g=new T.Group();let color=coats[p.coat]||coats.Карамельный,cat=p.species==='cat',dark=cat?'#a56b43':'#a47b58',cream=p.coat==='Чёрный'?'#777172':p.coat==='Серый'?'#d8dcdb':'#f3d9b6';if(p.coat==='Белый')dark='#d4c3b4';if(p.coat==='Чёрный')dark='#38363a';let scale=p.age<1?.85:1;g.scale.setScalar(scale);if(p.breed==='Мейн-кун')g.scale.set(scale*1.14,scale*1.12,scale*1.10);if(p.breed==='Такса')g.scale.set(scale*.88,scale*.76,scale*1.34);if(p.breed==='Шпиц')g.scale.set(scale*.83,scale*.87,scale*.85);if(p.breed==='Британская')g.scale.set(scale*1.08,scale*.95,scale*.95);const body=new T.Group();g.add(body);ell(body,color,0,.67,-.11,.59,.56,.83);ell(body,cream,0,.71,.475,.35,.45,.26);let rump=ell(body,color,0,.49,-.61,.62,.48,.5);let legs=[];for(let x of [-.36,.36])for(let z of [-.53,.39]){let l=new T.Group();l.position.set(x,.42,z);ell(l,color,0,-.04,0,.19,.39,.23);ell(l,cream,0,-.27,.09,.22,.15,.28);for(let toe of [-.095,0,.095])ell(l,cream,toe,-.285,.25,.082,.10,.10);body.add(l);legs.push(l)}const head=new T.Group();head.position.set(0,1.28,.55);body.add(head);ell(head,color,0,.03,0,cat?.69:.66,cat?.58:.59,.59);ell(head,color,-.42,-.07,.08,.28,.36,.33);ell(head,color,.42,-.07,.08,.28,.36,.33);if(cat){ear(head,color,'#dca29a',-.40,.33,-.105,.62);ear(head,color,'#dca29a',.40,.33,-.105,-.62)}else{for(let x of [-.59,.59]){let ear=ell(head,dark,x,.05,-.10,p.breed==='Корги'?.23:.24,p.breed==='Корги'?.43:.52,.31);ear.rotation.z=x>0?.29:-.29;if(p.breed==='Корги'||p.breed==='Шпиц')ear.position.y=.35}}
if(p.coat==='Пятнистый'){ell(head,dark,-.3,.24,.42,.29,.28,.13);ell(body,dark,.37,.87,-.12,.25,.36,.48)}
let eyes=[];for(let x of [-.267,.267]){ell(head,cream,x*.93,-.14,.49,.29,.225,.21);let eye=groupAt(head,x,.13,.515);ell(eye,'#49362e',0,0,0,.151,.181,.102);ell(eye,cat?'#81a66e':'#966e47',0,-.015,.075,.112,.132,.047);ell(eye,'#2b2d26',0,-.012,.11,cat?.07:.081,.112,.034);ell(eye,'#fff9ec',-.038,.048,.138,.047,.05,.024);ell(eye,'#fff',.036,-.055,.141,.018,.02,.012);eyes.push(eye);tube(head,[[x-.10,.35,.43],[x,.38,.46],[x+.09,.34,.45]],dark,.025);ell(head,'#d7aa91',x*1.4,-.14,.574,.092,.043,.028)}
ell(head,cat?'#aa6c73':'#54413b',0,-.075,.675,.12,.08,.08);tube(head,[[0,-.12,.65],[0,-.22,.65],[-.11,-.25,.63]],'#8f6257',.016);tube(head,[[0,-.22,.65],[.11,-.25,.63]],'#8f6257',.016);
if(cat&&['Карамельный','Рыжий','Серый'].includes(p.coat)){for(let i=-1;i<=1;i++){let x=i*.14;tube(head,[[x,.47,.40],[x*.75,.39,.47],[x*.48,.30,.52]],dark,.013)}for(let side of [-1,1]){tube(head,[[side*.53,.18,.31],[side*.61,.10,.37],[side*.59,.06,.47]],dark,.014)}}if(cat){for(let side of [-1,1])for(let j=0;j<3;j++)tube(head,[[side*.27,-.11-j*.065,.60],[side*.61,-.055-j*.10,.62],[side*.78,-.04-j*.12,.53]],'#e8ddc8',.006)}else{ell(head,cream,0,-.19,.51,.35,.27,.25);ell(head,'#54413b',0,-.07,.728,.15,.10,.079);ell(head,'#d89493',0,-.34,.64,.105,.115,.045)}
let tail=new T.Group();tail.position.set(0,.57,-.8);tube(tail,cat?[[0,0,0],[.12,.36,-.18],[.2,.72,-.25],[.38,.99,-.12],[.50,.97,.05]]:[[0,0,0],[.03,.22,-.20],[.15,.42,-.45],[.22,.54,-.58]],color,cat?.095:.15);body.add(tail);
if(p.outfit&&p.outfit!=='Без одежды'){let c=p.outfit==='Мятный шарф'?'#86b7a3':p.outfit==='Розовый бант'?'#d889a4':'#e5ad53';let collar=new T.Mesh(new T.TorusGeometry(.44,.07,12,32),mat(c));collar.rotation.x=Math.PI/2;collar.position.set(0,1.05,.40);body.add(collar);ell(body,c,0,1.03,.86,.13,.11,.08);ell(body,c,-.15,1.04,.83,.15,.09,.06);ell(body,c,.15,1.04,.83,.15,.09,.06)}
g.userData={pet:p.id,body,head,tail,legs,eyes};return g}
function tree(g,x,z,s=1){let t=groupAt(g,x,0,z);t.scale.setScalar(s);cyl(t,'#977451',0,.77,0,.12,1.54);tube(t,[[0,.75,0],[-.26,1.23,.1],[-.46,1.5,.13]],'#9e7f52',.07);ell(t,'#7fa369',0,1.75,0,.65,.76,.62);ell(t,'#a5bf79',-.40,1.63,.02,.51,.58,.47);ell(t,'#8caf70',.43,1.56,-.1,.48,.55,.49);ell(t,'#b3c88a',-.15,2.14,-.12,.40,.39,.39);ell(t,'#97b675',.25,1.96,.29,.40,.45,.36);soft(t,'#9cb381',0,.035,0,.88,.06,.88)}
function flower(g,x,z,c){cyl(g,'#6b9b69',x,.15,z,.018,.3);ell(g,c,x,.31,z,.09,.06,.09)}
function house(g,x,z,c,r,kind){let h=new T.Group();h.position.set(x,0,z);box(h,'#e7d6b7',0,.09,0,3.8,.18,3.05);box(h,c,0,1.15,0,3.45,2.1,2.7);roof(h,r,0,2.2,0,3.9,3.15,1.03);box(h,'#f8f2d9',0,.7,1.39,.8,1.4,.15);box(h,'#a98162',0,.68,1.49,.62,1.22,.05);ell(h,'#f1c96e',.20,.69,1.54,.05,.05,.05);for(let xx of [-1.12,1.12]){box(h,'#fff6e2',xx,1.35,1.4,.78,.76,.14);box(h,'#a9d2d7',xx,1.35,1.49,.57,.57,.04);box(h,'#fff5df',xx,1.35,1.53,.045,.6,.04);box(h,'#fff5df',xx,1.35,1.53,.63,.045,.04)}if(kind==='vet'){box(h,'#fff9ea',0,2.03,1.57,.82,.67,.15);box(h,'#e28585',0,2.03,1.66,.15,.51,.05);box(h,'#e28585',0,2.03,1.67,.51,.15,.06)}if(kind==='shop'){for(let i=0;i<8;i++){let b=box(h,i%2?'#ed9f86':'#fff3d4',-1.6+i*.46,1.88,1.78,.46,.12,.85);b.rotation.x=-.19}}g.add(h);return h}
function bed(g,x,z,up=0){let q=clickable(groupAt(g,x,0,z),'sleep');let color=up?'#8faf8f':'#f46958';ell(q,'#ad845c',0,.13,0,.90,.13,.67);ell(q,color,0,.27,0,.87,.23,.64);ell(q,'#e9d2aa',0,.38,0,.66,.13,.46);ring(q,color,0,.34,0,.66,.15,1,.72);for(let i=0;i<9;i++){let a=i/9*Math.PI*2;ell(q,color,.66*Math.cos(a),.38,.47*Math.sin(a),.21,.16,.21)}return q}
function bowl(g,x,z,c,food){let q=clickable(groupAt(g,x,0,z),food?'feed':'water');cyl(q,'#b2a183',0,.06,0,.38,.085);cyl(q,c,0,.16,0,.34,.23);ring(q,'#f5ebd4',0,.28,0,.30,.05);const fill=cyl(q,food?'#9b6b3f':'#4acfff',0,.255,0,.25,.025),pieces=[];if(food)for(let i=0;i<13;i++){let a=i*2.39;pieces.push(ell(q,i%2?'#b6844e':'#966c42',.20*Math.cos(a)*((i%3+1)/3),.29,.20*Math.sin(a)*((i%3+1)/3),.044,.03,.046))}else{pieces.push(ring(q,'#b8d5d5',0,.282,0,.17,.013),ring(q,'#a7cdd3',0,.282,0,.10,.008))}q.userData.bowlFill={fill,pieces,food};return q}
function carpet(g,x,z,c,w,d){let q=groupAt(g,x,.155,z);let m=cyl(q,c,0,.03,0,1,.032);m.scale.set(w,.032,d);m.userData.floorLayer=-2.5;ring(q,'#e9d8b8',0,.055,0,.82,.018,w,d).userData.floorLayer=-2.4;ring(q,'#e4cea3',0,.056,0,.70,.012,w,d).userData.floorLayer=-2.4;for(let i=0;i<16;i++){let a=i*Math.PI/8;let px=Math.cos(a)*w*.78,pz=Math.sin(a)*d*.78;ell(q,'#f2dfb6',px,.058,pz,.047,.015,.047).userData.floorLayer=-2.4}}
function sofa(g,x,z,up){let q=groupAt(g,x,0,z),c=up?'#82a28a':'#198db2';for(let side of [-1,1])for(let d of [-.37,.35]){let leg=box(q,'#97724f',side*1.22,.16,d,.13,.28,.15);leg.rotation.z=side*-.13}soft(q,c,0,.43,0,2.69,.55,.95);soft(q,c,0,1.02,-.44,2.72,.92,.35);for(let side of [-1,1]){soft(q,c,side*1.30,.72,0,.29,.60,1.02);soft(q,up?'#a9bda0':'#47bdd1',side*.63,.73,.11,1.15,.20,.74);soft(q,up?'#b3c8a9':'#55b7ce',side*.63,1.05,-.28,1.12,.62,.22);let cushion=soft(q,side<0?'#ffd05e':'#ff856d',side*.86,1.02,-.05,.43,.42,.18);cushion.rotation.z=side*-.18}return q}
function plant(g,x,z){let q=groupAt(g,x,0,z);cyl(q,'#bf966d',0,.30,0,.28,.60);ring(q,'#d9b38e',0,.60,0,.28,.036);cyl(q,'#775f43',0,.58,0,.23,.03);for(let i=0;i<8;i++){let a=i*2.4,h=.82+(i%3)*.10;let m=ell(q,i%2?'#779d6c':'#96b17b',Math.cos(a)*.26,h,Math.sin(a)*.26,.12,.36,.15);m.rotation.z=Math.sin(a)*.65;m.rotation.x=Math.cos(a)*.55; tube(q,[[0,.55,0],[Math.cos(a)*.10,h-.15,Math.sin(a)*.10],[Math.cos(a)*.20,h,Math.sin(a)*.20]],'#799260',.017)}}
function bath(g,x,z){let q=clickable(groupAt(g,x,0,z),'wash');soft(q,'#c7ddd5',0,.33,0,1.05,.60,.74);soft(q,'#eef5e5',0,.58,0,.99,.14,.68);soft(q,'#9bbfc1',0,.66,0,.78,.045,.49);for(let side of [-1,1]){soft(q,'#b5c9b7',side*.44,.65,0,.15,.12,.68)}tube(q,[[.35,.61,-.3],[.35,1.04,-.3],[.12,1.04,-.24],[.12,.94,-.17]],'#a6a99b',.046);soft(q,'#e5bd93',-.35,.74,.25,.18,.09,.18);return q}

class CanvasRenderer{
 // Software 3D fallback: a genuine depth buffer and interpolated vertex
 // lighting. Unlike painter sorting, overlapping triangles never cut
 // arbitrarily through the model. Low internal resolution keeps phones fast.
 constructor(){this.domElement=document.createElement('canvas');this.ctx=this.domElement.getContext('2d',{alpha:false});this.shadowMap={};this.scale=1;this.width=1;this.height=1;this.sphere=new T.SphereGeometry(1,18,14);this.cylinder=new T.CylinderGeometry(1,1,1,18);this.frame=0;this.lastDraw=0;this.linear=new Float32Array(256);for(let i=0;i<256;i++){let x=i/255;this.linear[i]=x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4)}this.lut=new Uint8Array(4096);for(let i=0;i<4096;i++){let x=i/4095;this.lut[i]=Math.round(255*(x<=.0031308?12.92*x:1.055*Math.pow(x,1/2.4)-.055))}}
 setPixelRatio(n){this.scale=Math.min(n,1.25)}
 setSize(w,h){let scale=Math.min(this.scale,.78,680/w,480/h);this.width=w;this.height=h;this.domElement.width=Math.max(1,Math.round(w*scale));this.domElement.height=Math.max(1,Math.round(h*scale));this.domElement.style.width=w+'px';this.domElement.style.height=h+'px';this.image=this.ctx.createImageData(this.domElement.width,this.domElement.height);this.depth=new Float32Array(this.domElement.width*this.domElement.height)}
 render(scene,camera){if(performance.now()-this.lastDraw<50||!this.image)return false;this.lastDraw=performance.now();const ctx=this.ctx,w=this.domElement.width,h=this.domElement.height,rgba=this.image.data,depth=this.depth,lut=this.lut,linear=this.linear;
 camera.updateMatrixWorld();scene.updateMatrixWorld(true);depth.fill(0);let bg=scene.background,br=lut[Math.floor(bg.r*4095)],bgc=lut[Math.floor(bg.g*4095)],bb=lut[Math.floor(bg.b*4095)];let packed=new Uint32Array(rgba.buffer);packed.fill((255<<24)|(bb<<16)|(bgc<<8)|br);
 let vp=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),m=new T.Matrix4(),normal=new T.Matrix3(),transparent=[],city=scene.userData?.urbanLighting===true,evening=scene.userData?.urbanEvening===true,light=new T.Vector3(evening?-1.35:city?-.72:-.5,1,city?.49:.65).normalize(),fog=city?scene.fog:null;
 // A subtle atmospheric distance fade in the software renderer mirrors the
 // WebGL scene fog without allocating another frame buffer.
 // Reject wholly off-camera static objects before vertex transforms/rasterization.
 // Cache local bounds by attribute identity/version; mutable, skinned or morphed
 // geometry remains uncullable because its resting bounds may be stale.
 const frustum=new T.Frustum().setFromProjectionMatrix(vp),box=new T.Box3(),worldSphere=new T.Sphere(),bounds=this.cullBounds??=new WeakMap();
 const visible=(o)=>{
  if(o.frustumCulled===false||o.isSkinnedMesh||o.morphTargetInfluences?.length)return true;
  const geo=o.geometry,position=geo?.attributes?.position;
  if(!position||typeof position.getX!=='function')return true;
  const usage=position.usage??position.data?.usage,version=position.version??position.data?.version;
  if(usage!==T.StaticDrawUsage||!Number.isFinite(version))return true;
  let cached=bounds.get(geo);
  if(!cached||cached.position!==position||cached.version!==version){
   // Use current vertex data rather than a potentially stale geometry.boundingSphere.
   box.setFromBufferAttribute(position);
   const sphere=box.getBoundingSphere(new T.Sphere());
   cached={position,version,sphere};bounds.set(geo,cached);
  }
  const local=cached.sphere;
  if(!(local.radius>=0)||!Number.isFinite(local.radius)||![local.center.x,local.center.y,local.center.z].every(Number.isFinite))return true;
  const e=o.matrixWorld.elements;
  // Gershgorin bound on the largest eigenvalue of A^T A. Unlike just the
  // largest axis length this is conservative under nested nonuniform+rotated
  // transforms (shear), and exact for orthogonal basis columns.
  const sx=e[0]*e[0]+e[1]*e[1]+e[2]*e[2],sy=e[4]*e[4]+e[5]*e[5]+e[6]*e[6],sz=e[8]*e[8]+e[9]*e[9]+e[10]*e[10];
  const xy=Math.abs(e[0]*e[4]+e[1]*e[5]+e[2]*e[6]),xz=Math.abs(e[0]*e[8]+e[1]*e[9]+e[2]*e[10]),yz=Math.abs(e[4]*e[8]+e[5]*e[9]+e[6]*e[10]);
  const stretch=Math.sqrt(Math.max(sx+xy+xz,sy+xy+yz,sz+xz+yz));
  worldSphere.center.copy(local.center).applyMatrix4(o.matrixWorld);
  worldSphere.radius=local.radius*stretch+1e-6*Math.max(1,local.radius*stretch);
  if(!Number.isFinite(worldSphere.radius)||![worldSphere.center.x,worldSphere.center.y,worldSphere.center.z].every(Number.isFinite))return true;
  return frustum.intersectsSphere(worldSphere);
 };
 const draw=(o)=>{let geo=o.geometry===sphereGeo?this.sphere:o.geometry===cylinderGeo?this.cylinder:o.geometry,pos=geo.attributes.position,norm=geo.attributes.normal;if(!pos)return;
 let index=geo.index,count=pos.count,uv=geo.attributes.uv,vc=geo.attributes.color,tex=o.material.map?.userData.pixelData,model=o.matrixWorld,me=model.elements; m.multiplyMatrices(vp,model);normal.getNormalMatrix(model);let e=m.elements,ne=normal.elements,pr=new Float32Array(count*4),color=o.material.color||new T.Color('#ffffff'),alpha=o.material.transparent?o.material.opacity:1,flat=o.material.isMeshBasicMaterial,cr=color.r,cg=color.g,cb=color.b;
 for(let i=0;i<count;i++){let x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),q=e[3]*x+e[7]*y+e[11]*z+e[15],k=i*4;if(q<.08){pr[k+2]=-1;continue}let xx=(e[0]*x+e[4]*y+e[8]*z+e[12])/q,yy=(e[1]*x+e[5]*y+e[9]*z+e[13])/q;pr[k]=(xx*.5+.5)*w;pr[k+1]=(-yy*.5+.5)*h;pr[k+2]=1/q;let shade=.78;if(norm&&!flat){let nx=norm.getX(i),ny=norm.getY(i),nz=norm.getZ(i),X=ne[0]*nx+ne[3]*ny+ne[6]*nz,Y=ne[1]*nx+ne[4]*ny+ne[7]*nz,Z=ne[2]*nx+ne[5]*ny+ne[8]*nz,len=Math.hypot(X,Y,Z)||1;shade=(city?.44:.58)+(city?.49:.34)*Math.max(0,(X*light.x+Y*light.y+Z*light.z)/len)+.08*Math.max(0,Y/len)}pr[k+3]=shade}
 for(let i=0;i<(index?index.count:count);i+=3){let i0=4*(index?index.getX(i):i),i1=4*(index?index.getX(i+1):i+1),i2=4*(index?index.getX(i+2):i+2);
 let ax=pr[i0],ay=pr[i0+1],aq=pr[i0+2],as=pr[i0+3],bx=pr[i1],by=pr[i1+1],bq=pr[i1+2],bs=pr[i1+3],cx=pr[i2],cy=pr[i2+1],cq=pr[i2+2],cs=pr[i2+3];if(aq<=0||bq<=0||cq<=0)continue;
 let area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(area)<.01)continue; // Keep both windings: imported city meshes can contain mixed face orientation.
  let minX=Math.max(0,Math.floor(Math.min(ax,bx,cx))),maxX=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx))),minY=Math.max(0,Math.floor(Math.min(ay,by,cy))),maxY=Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));if(minX>maxX||minY>maxY)continue;
 let inv=1/area,du=(by-cy)*inv,dv=(cy-ay)*inv,dyu=(cx-bx)*inv,dyv=(ax-cx)*inv,u0=((bx-(minX+.5))*(cy-(minY+.5))-(by-(minY+.5))*(cx-(minX+.5)))*inv,v0=((cx-(minX+.5))*(ay-(minY+.5))-(cy-(minY+.5))*(ax-(minX+.5)))*inv;
 for(let y=minY;y<=maxY;y++){let u=u0+(y-minY)*dyu,v=v0+(y-minY)*dyv,p=y*w+minX;for(let x=minX;x<=maxX;x++,p++,u+=du,v+=dv){let t=1-u-v;if(u<-.0001||v<-.0001||t<-.0001)continue;let z=u*aq+v*bq+t*cq;if(z<=depth[p]+.0000001)continue;let lightness=(u*as+v*bs+t*cs);let rr=cr,gg=cg,bl=cb;if(vc){rr*=u*vc.getX(i0/4)+v*vc.getX(i1/4)+t*vc.getX(i2/4);gg*=u*vc.getY(i0/4)+v*vc.getY(i1/4)+t*vc.getY(i2/4);bl*=u*vc.getZ(i0/4)+v*vc.getZ(i1/4)+t*vc.getZ(i2/4)}if(tex&&uv){let au=uv.getX(i0/4),av=uv.getY(i0/4),bu=uv.getX(i1/4),bv=uv.getY(i1/4),cu=uv.getX(i2/4),cv=uv.getY(i2/4),tu=(u*aq*au+v*bq*bu+t*cq*cu)/z,tv=(u*aq*av+v*bq*bv+t*cq*cv)/z,ix=Math.max(0,Math.min(tex.width-1,(tu*(tex.width-1))|0)),iy=Math.max(0,Math.min(tex.height-1,(tv*(tex.height-1))|0)),offset=(iy*tex.width+ix)*4;rr*=linear[tex.data[offset]];gg*=linear[tex.data[offset+1]];bl*=linear[tex.data[offset+2]]}if(evening){rr*=1.08;gg*=.94;bl*=.81}if(fog&&1/z>fog.near){let f=Math.min(1,(1/z-fog.near)/(fog.far-fog.near));f=f*f*(3-2*f);rr=rr*lightness*(1-f)+fog.color.r*f;gg=gg*lightness*(1-f)+fog.color.g*f;bl=bl*lightness*(1-f)+fog.color.b*f;lightness=1}let r=lut[Math.max(0,Math.min(4095,(rr*lightness*4095)|0))],g=lut[Math.max(0,Math.min(4095,(gg*lightness*4095)|0))],b=lut[Math.max(0,Math.min(4095,(bl*lightness*4095)|0))];if(alpha<.99){let q=p*4;rgba[q]=(rgba[q]*(1-alpha)+r*alpha)|0;rgba[q+1]=(rgba[q+1]*(1-alpha)+g*alpha)|0;rgba[q+2]=(rgba[q+2]*(1-alpha)+b*alpha)|0;}else{depth[p]=z;packed[p]=(255<<24)|(b<<16)|(g<<8)|r}}}
 }
 };scene.traverseVisible(o=>{if(o.isMesh&&visible(o)){if(o.material.transparent&&o.material.opacity<.99)transparent.push(o);else draw(o)}});transparent.sort((a,b)=>b.getWorldPosition(new T.Vector3()).distanceToSquared(camera.position)-a.getWorldPosition(new T.Vector3()).distanceToSquared(camera.position));transparent.forEach(draw);ctx.putImageData(this.image,0,0);return true
 }
}

const clampN=(n,a,b)=>Math.max(a,Math.min(b,n));
const insideRect=(x,z,r)=>x>r.minX&&x<r.maxX&&z>r.minZ&&z<r.maxZ;
function segmentHits(a,b,r){
 let lo=0,hi=1;for(const [v,d,min,max] of [[a.x,b.x-a.x,r.minX,r.maxX],[a.z,b.z-a.z,r.minZ,r.maxZ]]){if(Math.abs(d)<1e-8){if(v<=min||v>=max)return false;continue}let t1=(min-v)/d,t2=(max-v)/d;if(t1>t2)[t1,t2]=[t2,t1];lo=Math.max(lo,t1);hi=Math.min(hi,t2);if(lo>=hi)return false}return hi>0&&lo<1;
}
export function planWalk(from,to,bounds,rects=[]){
 const obstacles=rects.filter(r=>[r.minX,r.maxX,r.minZ,r.maxZ].every(Number.isFinite)).map(r=>({minX:r.minX-.3,maxX:r.maxX+.3,minZ:r.minZ-.3,maxZ:r.maxZ+.3}));
 const free=(x,z)=>x>=bounds.min.x+.2&&x<=bounds.max.x-.2&&z>=bounds.min.z+.2&&z<=bounds.max.z-.2&&!obstacles.some(r=>insideRect(x,z,r));
 const clear=(a,b)=>!obstacles.some(r=>segmentHits(a,b,r));
 if(!free(to.x,to.z))return null;if(clear(from,to))return [to];
 const step=Math.max(.85,Math.max(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z)/75),minX=bounds.min.x+.3,minZ=bounds.min.z+.3,nx=Math.floor((bounds.max.x-minX-.3)/step)+1,nz=Math.floor((bounds.max.z-minZ-.3)/step)+1;
 if(nx<=0||nz<=0||nx*nz>8000)return null;
 const positions=i=>({x:minX+(i%nx)*step,z:minZ+Math.floor(i/nx)*step}),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),count=nx*nz,walkable=new Int8Array(count);
 const nodeFree=i=>{if(!walkable[i]){const v=positions(i);walkable[i]=free(v.x,v.z)?1:-1}return walkable[i]===1};
 const near=v=>{let best=-1,bestD=Infinity,ix=clampN(Math.round((v.x-minX)/step),0,nx-1),iz=clampN(Math.round((v.z-minZ)/step),0,nz-1);for(let z=Math.max(0,iz-3);z<Math.min(nz,iz+4);z++)for(let x=Math.max(0,ix-3);x<Math.min(nx,ix+4);x++){let i=z*nx+x,w=positions(i),d=dist(v,w);if(nodeFree(i)&&d<bestD&&clear(v,w)){best=i;bestD=d}}return best};
 const start=near(from),goal=near(to);if(start<0||goal<0)return null;
 const costs=new Float64Array(count);costs.fill(Infinity);costs[start]=0;const prev=new Int32Array(count);prev.fill(-1);const done=new Uint8Array(count);const open=[start];
 while(open.length){let bestAt=0,best=Infinity;for(let i=0;i<open.length;i++){const n=open[i],d=costs[n]+dist(positions(n),positions(goal));if(d<best){best=d;bestAt=i}}const n=open.splice(bestAt,1)[0];if(done[n])continue;if(n===goal)break;done[n]=1;const x=n%nx,z=Math.floor(n/nx),a=positions(n);for(const off of [[1,0],[-1,0],[0,1],[0,-1]]){const xx=x+off[0],zz=z+off[1];if(xx<0||xx>=nx||zz<0||zz>=nz)continue;const j=zz*nx+xx;if(done[j]||!nodeFree(j)||!clear(a,positions(j)))continue;const cost=costs[n]+step;if(cost<costs[j]){costs[j]=cost;prev[j]=n;open.push(j)}}}
 if(start!==goal&&prev[goal]<0)return null;const route=[to];for(let n=goal;n>=0;n=prev[n]){const v=positions(n);route.push(new T.Vector3(v.x,to.y,v.z));if(n===start)break}route.reverse();const result=[];let current=from;for(let i=0;i<route.length;){let j=route.length-1;while(j>i&&!clear(current,route[j]))j--;if(!clear(current,route[j]))return null;result.push(route[j]);current=route[j];i=j+1}return result;
}
const mainMarker=a=>['home','home2','park','shop','vet','hotel'].includes(a)||a?.startsWith('pet:');
const intersects=(a,b,gap=5)=>a.x<b.x+b.w+gap&&a.x+a.w+gap>b.x&&a.y<b.y+b.h+gap&&a.y+a.h+gap>b.y;

const cornersOf=b=>{const out=[];for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])out.push(new T.Vector3(x,y,z));return out};
function cameraBasis(yaw,pitch){const right=new T.Vector3(Math.cos(yaw),0,-Math.sin(yaw)),normal=new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));return {right,normal,up:new T.Vector3().crossVectors(normal,right).normalize()}}
export function orbitFitDistance(bounds,focus,yaw,pitch,aspect,fov,widthFraction=.86,heightFraction=.82){const {right,normal,up}=cameraBasis(yaw,pitch),tanV=Math.tan(fov*Math.PI/360),tanH=tanV*Math.max(.2,aspect);let distance=.5;for(const corner of cornersOf(bounds)){const v=corner.sub(focus),depth=v.dot(normal);distance=Math.max(distance,depth+Math.abs(v.dot(right))/(tanH*widthFraction),depth+Math.abs(v.dot(up))/(tanV*heightFraction))}return distance*1.025}
function visibleObject(o){for(let p=o;p;p=p.parent)if(!p.visible)return false;return true}
const ancestor=(o,target)=>{for(let p=o;p;p=p.parent)if(p===target)return true;return false};
function opaqueMesh(o){const m=o.material;return o.isMesh&&visibleObject(o)&&!(Array.isArray(m)?m.every(x=>x.transparent&&x.opacity<.98):m?.transparent&&m.opacity<.98)}
function normalizeHitCoordinates(value,lo,hi){return clampN((value-lo)/Math.max(1e-5,hi-lo),0,1)}
// Rig indices are position-array offsets; classify articulated mesh triangles by
// their weighted vertex region, rather than relying on a screen-space rectangle.
function petRegionIndices(actor){const u=actor.userData,mesh=u.detail,rig=u.rig;if(!mesh?.geometry||!rig)return null;const n=mesh.geometry.attributes.position.count;if(u.careRegionIndices?.length===n)return u.careRegionIndices;const labels=new Uint8Array(n),weights=new Float32Array(n);const set=(arr,stride,region,threshold)=>{for(let i=0;i+1<(arr?.length||0);i+=stride){const id=Math.round(arr[i]/3),w=arr[i+1];if(id>=0&&id<n&&w>threshold&&w>weights[id]){labels[id]=region;weights[id]=w}}};set(rig.head,5,1,.28);set(rig.tail,2,2,.34);for(const arr of rig.legs||[])set(arr,2,3,.32);u.careRegionIndices=labels;return labels}
function projectedBox(world,b){const pts=cornersOf(b).map(v=>world.projectPoint(...v.toArray())),left=Math.min(...pts.map(v=>v.x)),right=Math.max(...pts.map(v=>v.x)),top=Math.min(...pts.map(v=>v.y)),bottom=Math.max(...pts.map(v=>v.y));return {x:(left+right)/2,y:(top+bottom)/2,rx:Math.max(12,(right-left)/2),ry:Math.max(12,(bottom-top)/2)}}
export class World{
 constructor(el,markers,cb){this.el=el;this.markers=markers;this.cb=cb;this.scene=new T.Scene();this.scene.background=new T.Color('#c7e2db');this.camera=new T.PerspectiveCamera(39,1,.1,100);try{this.renderer=new T.WebGLRenderer({antialias:false,alpha:false,powerPreference:'low-power',stencil:false,depth:true})}catch{this.renderer=new CanvasRenderer();el.dataset.renderMode='software-3d'};this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.25));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFSoftShadowMap;this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.09;el.appendChild(this.renderer.domElement);this.ambientLight=new T.HemisphereLight('#fff3e5','#819078',1.45);this.scene.add(this.ambientLight);let l=new T.DirectionalLight('#ffe8c8',2.0);l.position.set(-5,12,8);l.castShadow=true;l.shadow.mapSize.set(768,768);Object.assign(l.shadow.camera,{left:-13,right:13,top:13,bottom:-13,near:.5,far:38});l.shadow.bias=-.00018;l.shadow.normalBias=.035;this.sunLight=l;this.scene.add(l,l.target);let fill=new T.DirectionalLight('#d8e7e8',.48);fill.position.set(6,5,-4);this.fillLight=fill;this.scene.add(fill);this.cityLabels=true;this.cityTime='day';this.group=new T.Group();this.scene.add(this.group);this.pets=[];this.labels=[];this.angle=0;this.targetAngle=0;this.zoomed=false;this.view='home';this.focus=new T.Vector3();this.baseDistance=12;this.ray=new T.Raycaster();this.pointer=new T.Vector2();this.canvas=this.renderer.domElement;this.effects=[];this.ball=null;this.animation='';this.animUntil=0;this.resize=()=>{let w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);this.lastCityFrame='';this.cameraReady=false;this.sceneReady=false;this.labelLayoutDirty=true;for(const l of this.labels)this.hideLabel(l)};new ResizeObserver(this.resize).observe(el);this.resize();this.last=performance.now();this.render=this.render.bind(this);requestAnimationFrame(this.render)}
 clear(){for(const material of this.urbanMaterials||[])material.dispose();this.urbanMaterials=null;this.urbanFountain=null;this.streetLife=null;this.hidePlan();for(let c of this.group.children){c.traverse(o=>{if(o.isMesh&&o.material?.userData.petOwned)o.material.dispose();if(o.isMesh&&o.geometry!==sphereGeo&&o.geometry!==boxGeo&&o.geometry!==cylinderGeo&&o.geometry!==roundedGeo)o.geometry.dispose()})}this.group.clear();this.pets=[];this.labels=[];this.markers.innerHTML='';this.ball=null;this.effects=[];this.objects=[]}
 hideLabel(l){const b=l.b;b.dataset.ready='false';b.style.visibility='hidden';b.style.pointerEvents='none';b.setAttribute('aria-hidden','true');b.tabIndex=-1;b.disabled=true;l.visible=false}
 label(text,x,y,z,action){
  const b=document.createElement('button');b.type='button';b.className='marker'+(action.startsWith('object:')?' object':'')+(action.startsWith('pet:')?' pet-marker':'');b.innerHTML=icon(actionIcon(action.replace('object:','')))+'<span></span>';b.querySelector('span').textContent=text;b.setAttribute('aria-label',text);b.dataset.actionLabel=action;
  const l={b,p:new T.Vector3(x,y,z),action,visible:false,down:null};this.hideLabel(l);this.markers.append(b);this.labels.push(l);this.labelLayoutDirty=true;
  b.addEventListener('pointerdown',e=>{l.down=l.visible?{x:e.clientX,y:e.clientY,id:e.pointerId}:null});b.addEventListener('pointercancel',()=>{l.down=null});b.addEventListener('click',e=>{if(!l.visible)return;if(e.detail!==0){let a=l.down,r=b.getBoundingClientRect();l.down=null;if(!a||Math.hypot(e.clientX-a.x,e.clientY-a.y)>12||e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return}this.cb(action)});
 }
 updateLabels(){
  const stage=this.el.closest?.('#stage');if(!this.cameraReady||!this.sceneReady||this.view==='city'&&this.cityLabels===false||stage?.classList.contains('in-gesture')){for(const l of this.labels)this.hideLabel(l);return}
  const r=this.markers.getBoundingClientRect(),width=r.width,height=r.height;if(width<20||height<20)return;
  const hud=[];if(stage){const elements=stage.querySelectorAll('header,.scene-top button,.weather,.pet-panel,.scene-info,.scene-controls,.gesture:not([hidden])');for(const e of elements){const b=e.getBoundingClientRect();if(b.width&&b.height)hud.push({x:b.left-r.left,y:b.top-r.top,w:b.width,h:b.height})}}const nav=document.querySelector?.('.nav');if(nav){const b=nav.getBoundingClientRect();if(b.top<r.bottom&&b.bottom>r.top)hud.push({x:b.left-r.left,y:b.top-r.top,w:b.width,h:b.height})}
  const entries=[];for(const l of this.labels){if(this.labelLayoutDirty||!l.w){l.w=l.b.offsetWidth||60;l.h=l.b.offsetHeight||44}
   if(l.action.startsWith('pet:')){let a=this.pets.find(o=>o.p.id===l.action.slice(4))?.a;if(a){l.p.x=a.position.x;l.p.z=a.position.z+(this.view==='city'?.18:.45)}}else if(l.action==='object:ball'&&this.ball){l.p.x=this.ball.position.x;l.p.y=this.ball.position.y+.4;l.p.z=this.ball.position.z}
   const v=l.p.clone().project(this.camera);const x=(v.x*.5+.5)*width,y=(-v.y*.5+.5)*height;
   if(!Number.isFinite(x)||!Number.isFinite(y)||v.z<-1||v.z>1||x<-8||x>width+8||y<-8||y>height+8){this.hideLabel(l);continue}
   const priority=l.action.startsWith('pet:')?0:mainMarker(l.action)?1:2;if(this.view==='city'&&priority===2&&this.getZoomScale()>.62){this.hideLabel(l);continue}
   entries.push({l,x,y,priority,d:Math.hypot(x-width/2,y-height/2)})
  }
  entries.sort((a,b)=>a.priority-b.priority||a.d-b.d||String(a.l.action).localeCompare(String(b.l.action)));this.labelLayoutDirty=false;const occupied=[...hud];let count=0;
  for(const {l,x,y,priority} of entries){let selected=null,w=l.w,h=l.h;const vertical=h+8,horizontal=w*.72+6,offsets=[[0,0],[0,-vertical],[0,vertical],[-horizontal,0],[horizontal,0],[-horizontal,-vertical],[horizontal,-vertical],[-horizontal,vertical],[horizontal,vertical],[0,-vertical*2],[0,vertical*2],[-horizontal*2,0],[horizontal*2,0],[-horizontal,-vertical*2],[horizontal,-vertical*2],[-horizontal,vertical*2],[horizontal,vertical*2]];
   for(const [dx,dy] of offsets){const nx=clampN(x+dx,w/2+5,width-w/2-5),ny=clampN(y+dy,h/2+5,height-h/2-5),box={x:nx-w/2,y:ny-h/2,w,h};if(!occupied.some(o=>intersects(box,o))){selected={nx,ny,box};break}}
   if(!selected||(this.view==='city'&&priority===2&&count>=12)){this.hideLabel(l);continue}
   count++;occupied.push(selected.box);const b=l.b;b.style.left=selected.nx+'px';b.style.top=selected.ny+'px';b.style.visibility='visible';b.style.pointerEvents='auto';if(!l.visible){b.disabled=false;b.tabIndex=0;b.removeAttribute('aria-hidden');b.dataset.ready='true'}l.visible=true;
   const dx=x-selected.nx,dy=y-selected.ny,len=Math.hypot(dx,dy);b.classList.toggle('marker-shifted',len>14);b.style.setProperty('--leader-length',Math.max(0,len-Math.min(w,h)*.36)+'px');b.style.setProperty('--leader-angle',Math.atan2(dy,dx)+'rad');
  }
 }
 setCityTime(preset){if(!['day','evening'].includes(preset))return;this.cityTime=preset;if(this.view==='city'){this.configureLighting(true);this.scene.background.set(preset==='evening'?'#d8c6b8':'#bdcfdb');this.updateCamera(0);this.lastCityFrame=''}}
 setCityLabels(visible){this.cityLabels=!!visible;this.labelLayoutDirty=true;this.lastLabelFrame='';if(!visible&&this.view==='city')for(const l of this.labels)this.hideLabel(l)}
 // City-specific sunlight and atmospheric perspective. Keep the existing
 // warm, higher-fill lighting in the pet/home scenes so contact cues and
 // the original care appearance don't change.
 configureLighting(city){
  if(!this.sunLight)return;
  const a=this.ambientLight,l=this.sunLight,f=this.fillLight,evening=city&&this.cityTime==='evening';
  this.scene.userData.urbanLighting=city;this.scene.userData.urbanEvening=evening;this.scene.fog=city?new T.Fog(evening?'#d8c6b8':'#bdcfdb',48,160):null;
  a.color.set(city?(evening?'#c9d6eb':'#e1edf6'):'#fff3e5');a.groundColor.set(city?(evening?'#a69886':'#9c9b8a'):'#819078');a.intensity=city?(evening?1.0:1.12):1.45;
  l.color.set(city?(evening?'#ffc884':'#fff3e4'):'#ffe8c8');l.intensity=city?(evening?2.18:2.45):2;l.castShadow=true;
  f.color.set(city?'#c5d9ec':'#d8e7e8');f.intensity=city?.25:.48;
  this.renderer.toneMappingExposure=city?1.02:1.09;
  this.cityShadowKey=null;
  if(this.renderer.shadowMap){this.renderer.shadowMap.autoUpdate=!city;this.renderer.shadowMap.needsUpdate=true}
  if(!city){l.position.set(-5,12,8);l.target.position.set(0,0,0);Object.assign(l.shadow.camera,{left:-13,right:13,top:13,bottom:-13,near:.5,far:38});l.shadow.camera.updateProjectionMatrix();l.shadow.bias=-.00018;l.shadow.normalBias=.035}
 }
 updateCitySun(distance){
  if(!this.sunLight||this.view!=='city')return;
  if(this.scene.fog){this.scene.fog.near=Math.max(42,distance*1.25);this.scene.fog.far=this.scene.fog.near+Math.max(65,distance*1.1)}
  // Render the STATIC buildings' sun shadows once per quantized view cell,
  // rather than redrawing the entire shadow map for every moving car.
  const extent=Math.max(13,Math.min(58,Math.ceil(distance*.66/8)*8)),snap=Math.max(1.5,extent/15),x=Math.round(this.focus.x/snap)*snap,z=Math.round(this.focus.z/snap)*snap,key=[extent,x,z].join(':');
  if(key===this.cityShadowKey)return;this.cityShadowKey=key;
  const l=this.sunLight;l.position.set(x-(this.cityTime==='evening'?45:32),this.cityTime==='evening'?29:49,z+21);l.target.position.set(x,0,z);Object.assign(l.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:1,far:150});l.shadow.camera.updateProjectionMatrix();l.shadow.bias=-.00010;l.shadow.normalBias=.018;
  if(this.renderer.shadowMap)this.renderer.shadowMap.needsUpdate=true;
 }
 build(view,s){
  const key=view+':'+(view==='home'||view==='close'?s.house:'')+':'+s.active;
  const same=this.sceneKey===key&&this.cameraReady;const previous=same?{core:!!this.townScene?.coreBounds,focus:this.focus.clone(),angle:this.angle,targetAngle:this.targetAngle,zoom:this.getZoomScale(),follow:this.followPet,pets:this.pets.map(e=>({id:e.p.id,position:e.a.position.clone(),rotation:e.a.rotation.y,destination:e.a.userData.destination?.clone(),path:e.a.userData.walkPath?.map(v=>v.clone())}))}:null;
  this.cameraReady=false;this.sceneReady=false;this.followPet=false;this.closeBoundsCache=null;this.careProjection=null;this.townScene=null;this.parkScene=null;this.buildScene(view,s);this.sceneKey=key;
  if(previous&&previous.core===!!this.townScene?.coreBounds){this.focus.copy(previous.focus);this.angle=previous.angle;this.targetAngle=previous.targetAngle;this.setPinch(previous.zoom);this.followPet=previous.follow;for(const e of this.pets){const old=previous.pets.find(p=>p.id===e.p.id);if(!old)continue;const obstacles=this.view==='city'?this.townScene?.blocked:this.view==='park'?this.parkScene?.blocked:null;if(obstacles?.some(r=>insideRect(old.position.x,old.position.z,r)))continue;e.a.position.copy(old.position);e.a.rotation.y=old.rotation;e.x=old.position.x;e.z=old.position.z;if(old.destination){const route=planWalk(e.a.position,old.path?.at(-1)||old.destination,this.sceneBounds(),obstacles||[]);if(route?.length){e.a.userData.destination=route.shift();e.a.userData.walkPath=route}}}}
  this.clampFocus();this.updateCamera(0);this.labelLayoutDirty=true;this.lastLabelFrame='';
 }
 buildScene(view,s){this.townScene=null;this.parkScene=null;this.clear();this.view=view;this.lastCityFrame='';if(this.renderer instanceof CanvasRenderer)this.renderer.lastDraw=0;this.activeId=s.active;this.foam=[];let g=this.group;const grass='#83c779';this.angle=0;this.targetAngle=0;this.zoomed=view==='close';this.pinchScale=1;let city=view==='city',close=view==='close';this.configureLighting(city);this.baseDistance=city?22:close?5.1:view==='home'?10.5:12;this.focus.set(0,close?1.05:city?1.1:.7,0);this.scene.background.set(city?'#aecdbd':view==='home'||close?'#bde6ff':'#b3d2c1');let ground=box(g,grass,0,-.13,0,city?24:19,.2,city?24:19);ground.receiveShadow=true;
  if(city){
    const town=this.townScene=buildTownScene(s);g.clear();g.add(town.group);this.focus.set(...town.focus);this.baseDistance=town.distance;this.targetAngle=.12;this.angle=.12;this.scene.background.set(this.cityTime==='evening'?'#d8c6b8':'#bdcfdb');
    town.group.traverse(o=>{if(o.isMesh){o.receiveShadow=true;o.castShadow=(!!o.userData.cityAction||o.userData.urbanFurniture===true||o.name==='town-street-props')&&!o.userData.roadLayer&&!o.material?.transparent}});
    if(!(this.renderer instanceof CanvasRenderer))this.urbanMaterials=prepareUrbanMaterials(town.group);
    const park=town.coreLandmarks.find(q=>q.action==='park');this.urbanFountain=addCityFountain(park&&town.group.getObjectByName('town-lot-'+park.plotId));
    if(this.urbanFountain){this.urbanMaterials??=new Set();for(const m of this.urbanFountain.materials)this.urbanMaterials.add(m);this.urbanFountain.update(0)}
    this.streetLife=addStreetLife(g,s.town,this.residentTraffic,this.residentVisuals??=new Map(),town.blocked);
    this.residentTraffic=this.streetLife.runtime;
    // Only current scene addresses participate in ground picking; removed
    // or relocated legacy grid entries must never remain ghost hit targets.
    this.lots=town.landmarks.filter(l=>!town.coreLandmarks.some(c=>c.plotId===l.plotId)).map(l=>({x:l.position[0],z:l.position[2],id:l.plotId}));
    for(const l of town.coreLandmarks)this.label(l.label,...l.position,l.action);
    const p=s.pets.find(p=>p.id===s.active&&!p.missing&&p.location!=='hotel');
    if(p&&town.ready!==false){const a=animal(p),[x,y,z]=town.spawn;a.scale.multiplyScalar(.36);a.position.set(x,y,z);a.rotation.y=.12;g.add(a);const sh=contactShadow(g,x,z,.19);sh.scale.setScalar(.36);this.pets.push({a,p,x,z,shadow:sh,shadowScale:.36});this.label(p.name,x,.90,z+.18,'pet:'+p.id)}
    return;
  }
 if(view==='home'||close){let house=s.houses[s.house]||s.houses[0],up=house.level-1;
 box(g,'#9b7955',0,-.22,0,9.7,.45,8.35).userData.floorLayer=-4;let roomFloor=box(g,'#d2ad79',0,.035,0,9.7,.17,8.35);roomFloor.userData.floorLayer=-3.5;roomFloor.receiveShadow=true;
 for(let j=0;j<15;j++){let xx=-4.5+j*.64;let plank=box(g,['#edb679','#dea16c','#f6c587','#e7ab71'][j%4],xx,.13,0,.625,.025,8.28);plank.userData.floorLayer=-2.9;for(let k=0;k<2;k++){let zz=-2.7+k*3+(j%3)*.4;box(g,'#b7986d',xx,.145,zz,.613,.008,.015).userData.floorLayer=-2.8}}
 box(g,up?'#c4d2b5':'#ffebc4',0,1.80,-4.13,9.7,3.6,.24).userData.floorLayer=-2.3;box(g,'#63c1c4',-4.77,1.80,0,.22,3.6,8.2).userData.floorLayer=-2.3;
 for(let j=0;j<5;j++){let z=-3.4+j*1.6;box(g,'#469db6',-4.62,.65,z,.055,1.09,1.44);box(g,'#8bd6d6',-4.58,.65,z,.05,.94,1.28)}
 box(g,'#b59a72',0,.16,-3.96,9.45,.23,.12);box(g,'#feeacc',-4.62,.16,0,.13,.26,8.1);box(g,'#fff4d8',-4.63,1.22,0,.14,.08,8.1);
 soft(g,'#9c815e',.40,2.18,-3.97,2.42,1.7,.10);box(g,'#5bc8ff',.4,2.18,-3.86,2.20,1.49,.065);box(g,'#e5ddc1',.4,2.18,-3.81,.06,1.51,.05);box(g,'#e5ddc1',.4,2.18,-3.81,2.20,.06,.05);
 for(let i=0;i<4;i++){ell(g,['#b7ce9e','#c7d6a8','#a7c6a9','#c4d9b8'][i],-.4+i*.52,1.66,-3.77,.35,.24,.017)}
 box(g,'#e4d7b6',.4,1.37,-3.81,2.51,.13,.29);curtains(g,.4,-3.68);
 frame(g,-2.58,2.27,-3.93,.84,.96,'#b08d61');frame(g,-3.51,2.09,-3.93,.58,.68,'#86a77f');
 sofa(g,1.55,-2.53,up);lamp(g,3.75,-2.8);plant(g,-3.85,-3.1);table(g,3.25,-.92);toyBasket(g,3.3,1.77);
 bed(g,-3.0,-.95,up||house.bed);carpet(g,0,.55,house.level>=3?'#95aa9a':'#468aca',2.58,1.78);
 let feed=bowl(g,-2.22,1.47,'#fa7839',true),water=bowl(g,-1.34,1.50,'#119ada',false);
 if(house.feeder){soft(g,'#ede6cf',-3.05,.48,1.46,.55,.82,.68);soft(g,'#a3bc9c',-3.05,.88,1.46,.57,.15,.68);soft(g,'#cdbb92',-3.05,.45,1.86,.24,.28,.10)}
 if(house.waterer){soft(g,'#d1e4dc',-1.3,.51,2.28,.47,.79,.51);soft(g,'#95b8b2',-1.3,.91,2.28,.52,.13,.57)}
 bath(g,-3.22,2.8);this.ball=ell(g,'#ff4a42',2.1,.31,1.34,.26,.26,.26);this.ball.userData.objectAction='ball';ring(this.ball,'#fff6bb',0,0,0,1.005,.074);
 if(house.toy)ell(g,'#8eac98',2.9,.26,1.1,.21,.21,.21);

 shadow(g,1.55,-2.53,1.8,.72);shadow(g,-3,-.95,.94,.68);shadow(g,3.25,-.92,.70,.54)}
 else if(view==='park'){
    const park=this.parkScene=buildParkScene(s);g.add(park.group);this.focus.set(...park.focus);this.baseDistance=park.distance;this.scene.background.set('#9ddaff');
    this.ball=clickable(ell(g,'#ff4a42',2.1,.30,1.34,.22,.22,.22),'ball');this.ball.castShadow=true;
    for(const l of park.landmarks)this.label(l.label,...l.position,l.action);
  }
 else{let col=view==='vet'?'#e5f1e9':view==='shop'?'#f2e3bf':'#f4d7c0';box(g,col,0,-.04,0,10,.16,8);box(g,col,0,1.85,-4,10,3.7,.25);box(g,'#e1d8c6',-5,1.85,0,.22,3.7,8);if(view==='vet'){box(g,'#8db9aa',0,.64,-1.2,2.5,.18,1.4);for(let x of [-1,1])box(g,'#b6bcae',x,.3,-1.2,.13,.6,1);box(g,'#fff7ea',0,2.35,-3.8,1.4,1.2,.15);box(g,'#d78988',0,2.35,-3.68,.22,.8,.06);box(g,'#d78988',0,2.35,-3.67,.8,.22,.06)}else if(view==='shop'){for(let row=0;row<3;row++){box(g,'#b89a79',0,.55+row*.88,-3.4,6,.12,.6);for(let j=0;j<8;j++){box(g,['#e7bf8e','#9fbd9d','#dba3a2','#b3cbd2'][j%4],-2.6+j*.73,.84+row*.88,-3.35,.42,.48,.34)}}}else{bed(g,-2,-1.5,1);bed(g,1.5,-1.5,1);bowl(g,0,.9,'#94b6ad',true);plant(g,3,-2)}}
 let current=s.pets.find(p=>p.id===s.active)||s.pets[0];let pets=close?[current]:s.pets.filter(p=>p.house===s.house&&p.location==='home');if(view!=='home'&&!close)pets=[current].filter(Boolean);if(!pets.length&&current&&view==='home')pets=[];
 pets=pets.filter(p=>p&&!p.missing&&p.location!=='hotel');pets.forEach((p,i)=>{let a=animal(p);a.traverse(o=>{if(o.isMesh&&!a.userData.detail)o.castShadow=true});let x=close?.22:(i-(pets.length-1)/2)*1.75,z=close?.15:.40;a.position.set(x,view==='home'||close?.14:view==='park'?.15:.025,z);a.rotation.y=close?.10:-.10+i*.22;g.add(a);this.pets.push({a,p,x,z,shadow:contactShadow(g,x,z,view==='home'||close?.220:view==='park'?.17:.045)});if(!close&&view!=='home')this.label(p.name,x,2.65,z+.5,'pet:'+p.id)});if(close&&this.pets.length)this.focus.y=1.0;
 }
 residentTrip(homeId){return this.streetLife?.status(homeId)||null}
 sceneBounds(){const scene=this.view==='city'?this.townScene:this.view==='park'?this.parkScene:null;return scene?.walkBounds||scene?.bounds||new T.Box3(new T.Vector3(this.view==='city'?-12:-4,0,this.view==='city'?-12:-3.4),new T.Vector3(this.view==='city'?12:4,6,this.view==='city'?12:3.4))}
 clampFocus(){if(this.view!=='park')return;const b=this.sceneBounds();this.focus.x=clampN(this.focus.x,b.min.x,b.max.x);this.focus.z=clampN(this.focus.z,b.min.z,b.max.z)}
 getZoomScale(){return this.pinchScale||1}
 cityOrbit(){const sc=this.townScene,aspect=Math.max(.25,this.camera.aspect||1),yaw=(sc?.coreBounds&&!sc.coreBounds.isEmpty()? .12:0)+.26,pitch=Math.atan2(sc?.height||17,(sc?.distance||this.baseDistance)*.8);
  if(!sc?.coreBounds)return {distance:(sc?.distance||this.baseDistance)*Math.max(1.05,1.52/aspect),pitch,full:1.55};
  const focus=new T.Vector3(...sc.focus),center=sc.bounds.getCenter(new T.Vector3());center.y=focus.y;const core=orbitFitDistance(sc.coreBounds,focus,yaw,pitch,aspect,this.camera.fov,.88,.86),whole=orbitFitDistance(sc.bounds,center,yaw,pitch,aspect,this.camera.fov,.90,.86);return {distance:core,pitch,full:Math.max(1.3,whole/core),center};
 }
 setPinch(scale){if(!Number.isFinite(scale))return;const maximum=this.view==='city'?Math.max(1.75,this.cityOrbit().full*1.08):1.55;this.pinchScale=clampN(scale,this.view==='city'?.075:this.view==='park'?.42:this.view==='home'?.45:.72,maximum);this.lastCityFrame='';this.careProjection=null}
 rotateAngle(delta){if(!Number.isFinite(delta))return;this.targetAngle+=delta;if(this.view==='home'||this.view==='close')this.targetAngle=clampN(this.targetAngle,-.55,.6);else if(Math.abs(this.targetAngle)>Math.PI*4){const turns=Math.trunc(this.targetAngle/(Math.PI*2));this.targetAngle-=turns*Math.PI*2;this.angle-=turns*Math.PI*2}this.lastCityFrame=''}
 rotate(d){this.rotateAngle(d*.5)}
 resetCamera(){const scene=this.view==='city'?this.townScene:this.view==='park'?this.parkScene:null;this.followPet=false;if(scene?.focus)this.focus.set(...scene.focus);else this.focus.set(0,this.view==='close'?1.05:this.view==='city'?1.1:.7,0);this.angle=this.targetAngle=this.view==='city'?.12:0;this.setPinch(1);this.zoomed=false}
 toggleZoom(){const inMap=this.view==='city'||this.view==='park';if(inMap){const zoom=this.getZoomScale(),orb=this.view==='city'&&this.townScene?.coreBounds?this.cityOrbit():null;if(orb&&zoom<.7){this.followPet=false;this.focus.copy(orb.center);this.angle=this.targetAngle=.12;this.setPinch(orb.full);return false}if(orb&&zoom>1.3||!orb&&zoom<.7){this.resetCamera();return false}const active=this.pets.find(p=>p.p.id===this.activeId)||this.pets[0];if(active){this.focus.x=active.a.position.x;this.focus.z=active.a.position.z;if(this.view==='city')this.focus.y=active.a.position.y+.48;this.followPet=true}this.setPinch(this.view==='city'?.22:.62);return true}this.setPinch(this.getZoomScale()<.9?1:.76);return this.getZoomScale()<.9}
 closeFrameBounds(actor){const u=actor.userData,m=u.detail;if(!m?.geometry)return new T.Box3().setFromObject(actor);if(this.closeBoundsCache?.actor!==actor){const data=u.rest||m.geometry.attributes.position.array,b=new T.Box3().setFromBufferAttribute(new T.BufferAttribute(data,3));this.closeBoundsCache={actor,local:b}}m.updateWorldMatrix(true,false);return this.closeBoundsCache.local.clone().applyMatrix4(m.matrixWorld).expandByScalar(.04)}
 updateCamera(dt){
  if(dt>0)this.angle+=(this.targetAngle-this.angle)*Math.min(1,dt*7);const city=this.view==='city',close=this.view==='close',scene=city?this.townScene:this.view==='park'?this.parkScene:null,aspect=Math.max(.25,this.camera.aspect||1),scale=this.getZoomScale();
  if(this.followPet){const active=this.pets.find(p=>p.p.id===this.activeId)||this.pets[0];if(active){const f=dt?Math.min(1,dt*8):1;this.focus.x+=(active.a.position.x-this.focus.x)*f;this.focus.z+=(active.a.position.z-this.focus.z)*f;this.clampFocus()}}
  let yaw=this.angle+.26,near=.1,far=100;
  if(close&&this.pets.length){const a=(this.pets.find(e=>e.p.id===this.activeId)||this.pets[0]).a;a.updateWorldMatrix(true,true);const b=this.closeFrameBounds(a);if(!b.isEmpty()){yaw=this.angle+.84;const pitch=.16,basis=cameraBasis(yaw,pitch),center=b.getCenter(new T.Vector3()),wide=aspect>1.15,fit=orbitFitDistance(b,center,yaw,pitch,aspect,this.camera.fov,wide?.72:.85,wide?.67:.72);const distance=fit*scale;const offset=(wide?-.05:.10)*distance*Math.tan(this.camera.fov*Math.PI/360);this.focus.copy(center).addScaledVector(basis.up,offset);this.camera.position.copy(this.focus).addScaledVector(basis.normal,distance)}}
  else if(city){const orb=this.cityOrbit(),d=orb.distance*scale,basis=cameraBasis(yaw,orb.pitch);this.camera.position.copy(this.focus).addScaledVector(basis.normal,d);this.updateCitySun(d);const b=this.sceneBounds(),span=Math.max(b.max.x-b.min.x,b.max.z-b.min.z,b.max.y-b.min.y);far=Math.max(100,span*6,d*4);near=Math.max(.1,Math.min(1.5,d*.012))}
  else{const fit=this.view==='home'?Math.max(1,1.22/aspect):aspect<.82?1.12:1,base=scene?.distance||this.baseDistance,height=(scene?.height||(close?2.15:5.7))*fit*scale,d=base*fit*scale,z=d*(close?1:.9);this.camera.position.set(this.focus.x+Math.sin(yaw)*z,this.focus.y+height-.7,this.focus.z+Math.cos(yaw)*z)}
  if(this.camera.far!==far||this.camera.near!==near){this.camera.far=far;this.camera.near=near;this.camera.updateProjectionMatrix()}
  this.camera.lookAt(this.focus);this.camera.updateMatrixWorld(true);this.cameraReady=true;
 }
 panByPixels(dx,dy){if(!['city','park'].includes(this.view)||!this.cameraReady||!Number.isFinite(dx)||!Number.isFinite(dy))return;this.updateCamera(0);const r=this.canvas.getBoundingClientRect();if(!r.width||!r.height)return;
  const plane=new T.Plane(new T.Vector3(0,1,0),-.14),a=new T.Vector3(),b=new T.Vector3(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(0,0),this.camera);if(!ray.ray.intersectPlane(plane,a))return;ray.setFromCamera(new T.Vector2(dx/r.width*2,-dy/r.height*2),this.camera);if(!ray.ray.intersectPlane(plane,b))return;
  this.followPet=false;this.focus.x+=a.x-b.x;this.focus.z+=a.z-b.z;this.clampFocus();this.lastCityFrame='';this.updateCamera(0);
 }
 play(mode,careInfo){this.animation=mode;this.animUntil=performance.now()+2200;const active=this.pets.find(p=>p.p.id===this.activeId)||this.pets[0];if(active)reactPet?.(active.a,mode,performance.now(),careInfo?.strength??1,careInfo);if(['feed','water'].includes(mode)&&careInfo)this.fillCareBowl(mode,careInfo.coverage);if(mode==='ball'&&this.ball)this.launchBall(careInfo)}
 bubble(){let active=this.pets.find(o=>o.p.id===this.activeId)||this.pets[0];if(!active||active.a.userData.detail)return;let p=active.a.position;let i=new T.Mesh(new T.SphereGeometry(.072+Math.random()*.075,12,8),new T.MeshStandardMaterial({color:'#e4faff',transparent:true,opacity:.76,roughness:.2}));i.position.set(p.x+(Math.random()-.5)*.8, .70+Math.random()*.73,p.z+.22+Math.random()*.27);if(this.animation==='wash'){if(this.foam.length<32){let q=i.position.clone().sub(p);i.position.copy(q);active.a.add(i);this.foam.push(i);if(this.foam.length>8&&Math.random()<.30){let l=this.foam[this.foam.length-1];l.scale.setScalar(1.3)}}else i.geometry.dispose()}else{if(this.foam.length){let f=this.foam.pop();f.parent?.remove(f);f.geometry.dispose();f.material.dispose()}this.group.add(i);this.effects.push({i,t:performance.now()})}}
 clearFoam(){for(let f of this.foam||[]){f.parent?.remove(f);f.geometry.dispose();f.material.dispose()}this.foam=[];for(const e of this.pets){const u=e.a.userData;if(u.care){u.care.amount=0;u.care.wet=0;u.care.moisture=[0,0,0];u.care.coatDirty=true;u.care.amounts=[0,0,0];u.care.foam.forEach(m=>m.visible=false);u.care.drops.forEach(m=>m.visible=false);if(['wash','rinse','wet','dry'].includes(u.reaction?.mode))u.reaction=null}}}
 projectPoint(x,y,z){let v=new T.Vector3(x,y,z).project(this.camera);let r=this.canvas.getBoundingClientRect();return {x:r.left+(v.x*.5+.5)*r.width,y:r.top+(-v.y*.5+.5)*r.height}}
 rayAt(e){let r=this.canvas.getBoundingClientRect();this.pointer.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);this.ray.setFromCamera(this.pointer,this.camera);return this.ray}
 getHit(e){if(!this.cameraReady||!this.sceneReady)return null;const ray=this.rayAt(e);this.group.updateMatrixWorld(true);
  if(this.view==='city'&&this.townScene){const hits=ray.intersectObjects(this.group.children,true);for(const hit of hits){if(!visibleObject(hit.object))continue;let o=hit.object;while(o&&!o.userData.pet&&!o.userData.objectAction&&!o.userData.cityAction)o=o.parent;if(o)return o.userData.cityAction|| (o.userData.pet?'pet:'+o.userData.pet:'object:'+o.userData.objectAction);if(hit.object.name==='new-district-roads'||hit.object.name==='project-overlay'){
   const lot=this.lots?.find(p=>Math.abs(p.x-hit.point.x)<5&&Math.abs(p.z-hit.point.z)<5);
   if(lot)return 'city:lot:'+lot.id;
  }
  if(!hit.object.material?.transparent)break}return null}
  let objects=[];this.group.traverse(o=>{if(o.userData.pet||o.userData.objectAction)objects.push(o)});let hits=ray.intersectObjects(objects,true);if(!hits.length){
   // Minimum target for small bowls and the ball on portrait screens.
   let nearest=null,d=24;
   for(const obj of objects){
    if(!obj.userData.objectAction)continue;
    const c=new T.Box3().setFromObject(obj).getCenter(new T.Vector3()),pt=this.projectPoint(c.x,c.y,c.z);
    const dist=Math.hypot(pt.x-e.clientX,pt.y-e.clientY);
    if(dist<d){nearest='object:'+obj.userData.objectAction;d=dist}
   }
   return nearest;
  }
  let o=hits[0].object;while(o&&!o.userData.pet&&!o.userData.objectAction)o=o.parent;return o?.userData.pet?'pet:'+o.userData.pet:o?.userData.objectAction?'object:'+o.userData.objectAction:null
 }
 walkTo(e){if(!this.cameraReady||!this.sceneReady||!['home','park','city'].includes(this.view)||!this.pets.length)return false;const selected=this.pets.find(o=>o.p.id===this.activeId);if(!selected)return false;const scene=this.view==='city'?this.townScene:this.view==='park'?this.parkScene:null,ray=this.rayAt(e),v=new T.Vector3(),floor=scene?.walkY??.14;if(!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-floor),v))return false;const bounds=this.sceneBounds().clone();
  if(this.view==='city')for(const point of [selected.a.position,v]){
   bounds.expandByPoint(point.clone().addScalar(3));bounds.expandByPoint(point.clone().addScalar(-3));
  }
  if(v.x<bounds.min.x||v.x>bounds.max.x||v.z<bounds.min.z||v.z>bounds.max.z)return false;
  const route=planWalk(selected.a.position,v,bounds,scene?.blocked||[]);if(!route?.length)return false;selected.a.userData.destination=route.shift();selected.a.userData.walkPath=route;this.lastCityFrame='';return true
 }
 careObject(mode){if(mode==='ball')return this.ball||null;let result=null;if(mode==='feed'||mode==='water')this.group.traverse(o=>{if(o.userData.objectAction===mode&&!result)result=o});return result}
 activePet(){return this.pets.find(e=>e.p.id===this.activeId)||null}
 gestureTarget(mode){const obj=this.careObject(mode);if(obj){obj.updateWorldMatrix(true,true);const b=new T.Box3().setFromObject(obj);if(!b.isEmpty())return this.projectPoint(...b.getCenter(new T.Vector3()).toArray())}const area=this.gestureBounds(mode);if(area)return {x:area.x,y:area.y};const p=this.activePet()?.a.position||new T.Vector3();return this.projectPoint(p.x,1,p.z+.3)}
 gestureBounds(mode){if(!this.cameraReady)return null;const obj=this.careObject(mode);if(obj){obj.updateWorldMatrix(true,true);const b=new T.Box3().setFromObject(obj);return b.isEmpty()?null:projectedBox(this,b)}const a=this.activePet()?.a;if(!a||this.view!=='close')return null;const m=a.userData.detail;
  if(!m?.geometry){a.updateWorldMatrix(true,true);return projectedBox(this,new T.Box3().setFromObject(a))}
  const pos=m.geometry.attributes.position,r=this.canvas.getBoundingClientRect();m.updateWorldMatrix(true,false);const key=[m.uuid,pos.version,this.camera.position.x.toFixed(3),this.camera.position.y.toFixed(3),this.camera.position.z.toFixed(3),...this.camera.quaternion.toArray().map(n=>n.toFixed(4)),this.camera.aspect.toFixed(4),r.width,r.height].join(':');if(this.careProjection?.key===key)return this.careProjection.bounds;
  const matrix=new T.Matrix4().multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse).multiply(m.matrixWorld),v=new T.Vector3(),region=petRegionIndices(a);let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;const stride=Math.max(1,Math.ceil(pos.count/7500));for(let i=0;i<pos.count;i+=stride){if(region?.[i]===2)continue;v.fromBufferAttribute(pos,i).applyMatrix4(matrix);if(!Number.isFinite(v.x)||!Number.isFinite(v.y))continue;const x=r.left+(v.x*.5+.5)*r.width,y=r.top+(-v.y*.5+.5)*r.height;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)}
  const bounds=Number.isFinite(left)?{x:(left+right)/2,y:(top+bottom)/2,rx:Math.max(12,(right-left)/2),ry:Math.max(12,(bottom-top)/2)}:projectedBox(this,this.closeFrameBounds(a));this.careProjection={key,bounds};return bounds
 }
 careHit(e,mode){if(!this.cameraReady||!this.sceneReady||!Number.isFinite(e.clientX)||!Number.isFinite(e.clientY))return null;const rect=this.canvas.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)return null;
  const obj=this.careObject(mode),a=this.activePet()?.a;if(!obj&&(!a||this.view!=='close'||['feed','water','ball'].includes(mode)))return null;const root=obj||a;this.group.updateMatrixWorld(true);const ray=this.rayAt(e),u=a?.userData,targets=[];if(!obj&&u?.detail?.isMesh)targets.push(u.detail);else root.traverse(o=>{if(o.isMesh&&visibleObject(o)&&!o.userData?.careEffect)targets.push(o)});const hits=ray.intersectObjects(targets,false),hit=hits.find(h=>visibleObject(h.object));if(!hit)return null;
  // Don't register a touch through a solid object in front of the selected surface.
  const obstruction=ray.intersectObjects(this.group.children.filter(o=>!ancestor(root,o)),true).find(h=>visibleObject(h.object)&&opaqueMesh(h.object)&&!ancestor(h.object,root));if(obstruction&&obstruction.distance+.035<hit.distance)return null;
  const mesh=hit.object,local=mesh.worldToLocal(hit.point.clone()),actorLocal=(a||root).worldToLocal(hit.point.clone()),face=hit.face,regionMap=!obj&&u?.detail===mesh?petRegionIndices(a):null;let bary=null,region=obj?mode:'body';
  if(face&&mesh.geometry?.attributes.position){const attr=mesh.geometry.attributes.position,v0=new T.Vector3().fromBufferAttribute(attr,face.a),v1=new T.Vector3().fromBufferAttribute(attr,face.b),v2=new T.Vector3().fromBufferAttribute(attr,face.c);const weights=new T.Triangle(v0,v1,v2).getBarycoord(local,new T.Vector3());if(weights)bary=weights.toArray();if(regionMap&&bary){const scores=[0,0,0,0];[face.a,face.b,face.c].forEach((i,j)=>scores[regionMap[i]||0]+=Math.max(0,bary[j]));const winner=scores.indexOf(Math.max(...scores));region=['body','head','tail','paws'][winner]}}
  if(!obj&&!regionMap){if(ancestor(mesh,u.head))region='head';else if(ancestor(mesh,u.tail))region='tail';else if(u.legs?.some(l=>ancestor(mesh,l)))region='paws'}
  if(!obj&&region==='tail')return null;const area=this.gestureBounds(mode);if(!area)return null;const nx=normalizeHitCoordinates(e.clientX,area.x-area.rx,area.x+area.rx),ny=normalizeHitCoordinates(e.clientY,area.y-area.ry,area.y+area.ry),zone=!obj&&u?.detail===mesh?(local.z>.37?0:local.z<-.23?2:1):Math.min(2,Math.floor(nx*3));return {region,local:local.toArray(),actorLocal:actorLocal.toArray(),point:hit.point.toArray(),uv:hit.uv?{x:hit.uv.x,y:hit.uv.y}:null,meshId:mesh.uuid,face:face?[face.a,face.b,face.c]:null,bary,nx,ny,bodyX:nx,bodyY:ny,zone,x:e.clientX,y:e.clientY}
 }
 gestureHit(e,mode){return this.careHit(e,mode)}
 projectCareHit(hit){if(!hit?.meshId)return null;const m=this.group.getObjectByProperty('uuid',hit.meshId);if(!m||!visibleObject(m))return null;let p=new T.Vector3(...hit.local);const a=m.geometry?.attributes.position;if(hit.face&&hit.bary&&a){const [i,j,k]=hit.face,[x,y,z]=hit.bary;if(Math.max(i,j,k)<a.count){p=new T.Vector3().fromBufferAttribute(a,i).multiplyScalar(x).addScaledVector(new T.Vector3().fromBufferAttribute(a,j),y).addScaledVector(new T.Vector3().fromBufferAttribute(a,k),z)}}m.localToWorld(p);return this.projectPoint(...p.toArray())}
 fillCareBowl(mode,coverage=1){const obj=this.careObject(mode),b=obj?.userData.bowlFill;if(!b)return;const t=clampN(Number.isFinite(coverage)?coverage:1,0,1);b.fill.position.y=.075+.18*t;b.fill.visible=t>.025;b.pieces.forEach((m,i)=>{m.visible=t>(b.food?i/(b.pieces.length*1.10):.28);if(!b.food)m.position.y=.10+.182*t});}
 setCareFocus(mode){if(this.view==='home'&&['sleep','feed','water'].includes(mode)){
 this.savedZoom=this.getZoomScale();this.setPinch(.68);
 if(mode==='sleep'){this.focus.set(-2.2,.65,-.55);return}
 this.focus.set(mode==='feed'?-1.5:-.8,.65,.65);this.fillCareBowl(mode,0)}}
 resetCareFocus(){if(this.view==='home'){if(this.savedZoom){this.setPinch(this.savedZoom);this.savedZoom=null}this.focus.set(0,.7,0);this.fillCareBowl('feed',1);this.fillCareBowl('water',1)}}
 launchBall(info={},done){if(!this.ball)return;const active=this.activePet(),bounds=this.sceneBounds(),blocked=this.parkScene?.blocked||[],from=this.ball.position.clone(),strength=clampN(Number(info.strength)||.65,.20,1),yaw=this.angle+.26,direction=info.direction||{x:-.4,y:-.9};let dx=Number(direction.x)||0,dy=Number(direction.y)||0,len=Math.hypot(dx,dy)||1;dx/=len;dy/=len;const xdir=Math.cos(yaw)*dx+Math.sin(yaw)*dy,zdir=-Math.sin(yaw)*dx+Math.cos(yaw)*dy;let target=new T.Vector3(from.x,.30,from.z),route=null;for(let t=2.0+strength*3.1;t>.2;t*=.70){const end=new T.Vector3(clampN(from.x+xdir*t,bounds.min.x+.55,bounds.max.x-.55),this.parkScene?.walkY??.14,clampN(from.z+zdir*t,bounds.min.z+.55,bounds.max.z-.55));if(this.view==='home'&&(end.x>2.65||end.x< -2.35||end.z< -1.6))continue;const path=active?planWalk(active.a.position,end,bounds,blocked):[end];if(path?.length){target.set(end.x,.30,end.z);route=path;break}}if(!active||!route?.length)return false;
  const actor=active.a,back=planWalk(target,from.clone().setY(.14),bounds,blocked);
  if(!back?.length)return false;
  actor.userData.destination=route.shift();actor.userData.walkPath=route;
  this.ball.userData.flight={t:performance.now(),from,to:target,actor,back,phase:'chase',done};
  reactPet(actor,'ball',performance.now(),.85);return true;
 }
 groundAt(e){
  const hit=new T.Vector3();
  if(!this.cameraReady||!this.rayAt(e).ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-.14),hit))return null;
  return {x:hit.x,z:hit.z};
 }
 showPlan(tool){
  this.hidePlan();this.planLayer=designLayer(tool);this.group.add(this.planLayer);
  this.lastCityFrame='';
 }
 hidePlan(){
  if(this.planLayer){this.group.remove(this.planLayer);this.planLayer.traverse(o=>o.geometry?.dispose())}
  this.planLayer=null;this.lastCityFrame='';
 }
 cancelFetch(){
  const f=this.ball?.userData.flight;if(!f)return;
  this.ball.position.copy(f.from);delete this.ball.userData.flight;
  f.actor.position.y=.14;f.actor.userData.destination=null;f.actor.userData.walkPath=[];
 }
 tickFetch(now,dt){
  const ball=this.ball,f=ball?.userData.flight;if(!f)return;
  const {actor,from,to}=f,u=actor.userData,t=Math.min(1,(now-f.t)/850);
  if(f.phase==='chase'){
   ball.position.lerpVectors(from,to,1-(1-t)**2);
   ball.position.y+=Math.abs(Math.sin(t*Math.PI*2))*(1-t)*1.75;
   ball.rotation.x+=dt*9;
   if(t===1&&!u.destination){f.phase='pounce';f.t=now;reactPet(actor,'train',now,1)}
  }else if(f.phase==='pounce'){
   actor.position.y=.14+.25*Math.sin(Math.min(1,t*2)*Math.PI);
   if(t>=.5){f.phase='return';u.destination=f.back.shift();u.walkPath=f.back}
  }else{
   const lead=Math.min(.75,actor.position.distanceTo(from));
   ball.position.set(actor.position.x+Math.sin(actor.rotation.y)*lead,from.y+.08*Math.abs(Math.sin(now*.012)),actor.position.z+Math.cos(actor.rotation.y)*lead);
   ball.rotation.x-=dt*11;
   if(!u.destination){ball.position.copy(from);delete ball.userData.flight;f.done?.()}
  }
 }

 render(now){
  requestAnimationFrame(this.render);if(now-this.last<33)return;const dt=Math.min(.05,(now-this.last)/1000);this.last=now;const time=now/1000;this.updateCamera(dt);let mobileMotion=false;
  for(const entry of this.pets){const {a,p,shadow:sh,shadowScale=1}=entry,u=a.userData;let active=p.id===this.activeId&&now<this.animUntil,walking=!!u.destination;
   if(walking){const dest=u.destination,dx=dest.x-a.position.x,dz=dest.z-a.position.z,d=Math.hypot(dx,dz),speed=this.ball?.userData.flight?.actor===a?3.5:this.view==='city'?4.5:1.9;if(d>.08){const step=Math.min(d,dt*speed);a.position.y+=(dest.y-a.position.y)*Math.min(1,dt*9);a.position.x+=dx/d*step;a.position.z+=dz/d*step;a.rotation.y=Math.atan2(dx,dz)}else{a.position.x=dest.x;a.position.z=dest.z;entry.x=a.position.x;entry.z=a.position.z;u.destination=u.walkPath?.shift()||null;walking=!!u.destination;if(!walking&&!this.ball?.userData.flight)a.rotation.y=.12}}
   else if(this.view!=='close'&&this.view!=='home'&&this.view!=='city')a.position.x=entry.x+Math.sin(time*.6+p.id.length)*.32;
   if(active&&this.animation==='ball'&&!walking&&this.view!=='city')a.position.x=entry.x+Math.sin(time*4)*.26;
   animateDetail(a,time,this.animation,active,walking,now);
   if(!u.detail){u.body.position.y=Math.sin(time*2.2)*.018+(active&&this.animation==='ball'?Math.abs(Math.sin(time*7))*.23:0);u.head.rotation.z=Math.sin(time*1.35)*.045+(active&&this.animation==='pet'?.13:0);u.head.rotation.x=active&&(this.animation==='feed'||this.animation==='water')?.32+Math.sin(time*8)*.07:Math.sin(time*1.7)*.025;const blink=Math.max(.08,1-Math.max(0,Math.sin(time*.9+p.id.length)-.96)*25);u.eyes?.forEach(e=>e.scale.y=blink);u.tail.rotation.y=Math.sin(time*(active?8:3.3))*.22;u.tail.rotation.x=Math.sin(time*2)*.05;if(walking||active&&this.animation==='ball')u.legs.forEach((l,i)=>l.rotation.x=Math.sin(time*10+i)*.3);else u.legs.forEach(l=>l.rotation.x*=.8)}
   if(sh){sh.position.x=a.position.x;sh.position.z=a.position.z;sh.scale.setScalar(shadowScale*(1+u.body.position.y*.04))}mobileMotion ||= walking||active;
  }
  this.tickFetch(now,dt);
  this.effects=this.effects.filter(e=>{if(now-e.t>1400){this.group.remove(e.i);e.i.geometry.dispose();e.i.material.dispose();return false}e.i.position.y+=dt*.32;e.i.material.opacity=.7*(1-(now-e.t)/1400);return true});
  const cameraKey=[this.angle.toFixed(4),this.camera.aspect.toFixed(4),this.focus.x.toFixed(3),this.focus.z.toFixed(3),this.getZoomScale().toFixed(4),this.view,this.pets.map(e=>[e.a.position.x.toFixed(2),e.a.position.z.toFixed(2)].join(',')).join(';')].join(':');
  if(this.view==='city'){this.streetLife?.(time,this.focus);this.urbanFountain?.update(time)}
  // Street-level traffic, walking and fountain motion update at the normal
  // 30Hz render cadence in WebGL; distant overview/fallback stays throttled.
  const cityFrameInterval=this.renderer instanceof CanvasRenderer?200:this.getZoomScale()<.72?33:65;
  const frameKey=this.view==='city'&&!mobileMotion?cameraKey+':'+Math.floor(now/cityFrameInterval):'';let rendered=false;if(!frameKey||frameKey!==this.lastCityFrame){rendered=this.renderer.render(this.scene,this.camera)!==false;if(rendered){this.lastCityFrame=frameKey;this.sceneReady=true}};
  const labelKey=cameraKey+':'+(this.el.closest?.('#stage')?.classList.contains('in-gesture')?'care':'normal');if((rendered||frameKey&&frameKey===this.lastCityFrame)&&(this.labelLayoutDirty||labelKey!==this.lastLabelFrame||this.view!=='city'&&rendered)){this.updateLabels();this.lastLabelFrame=labelKey}
 }
}
