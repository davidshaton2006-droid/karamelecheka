import {sites,position,siteAngle,siteDoor,extent,gridRadius,network,sampleRoute,baseStreets,nearest,distance as roadDistance} from './streets.js?v=070';
import {createResidentTraffic,syncResidentTraffic,stepResidentTraffic,residentTrafficSnapshot} from './resident-traffic.js?v=070';
import {prepareTrafficPath,trafficVisualPose,findParkingPose,trafficParkedPose} from './traffic-visual.js?v=070';
import {project,custom} from './streets.js?v=070';
import * as T from './vendor/three.module.js';

// Original procedural geometry. The same vertex-coloured meshes are used by
// WebGL and the CPU triangle renderer; no textures or proprietary city assets.
export const TOWN_SPACING = 12;
const G = {
  box: new T.BoxGeometry(1, 1, 1),
  sphere: new T.SphereGeometry(1, 9, 6),
  lowSphere: new T.SphereGeometry(1, 6, 4),
  cylinder: new T.CylinderGeometry(1, 1, 1, 12),
  cone: new T.ConeGeometry(1, 1, 9),
  ring: new T.RingGeometry(.78, 1, 32),
};
// A triangular prism with a flat front/side normal (not smoothed across corners).
const prism = new T.BufferGeometry();
const v = [-.5,0,-.5, .5,0,-.5, 0,1,-.5, -.5,0,.5, .5,0,.5, 0,1,.5];
const faces = [0,2,1,3,4,5,0,3,5,0,5,2,1,2,5,1,5,4,0,1,4,0,4,3];
prism.setAttribute('position',new T.Float32BufferAttribute(faces.flatMap(i=>v.slice(3*i,3*i+3)),3));prism.computeVertexNormals();G.prism=prism;
const material = new T.MeshStandardMaterial({vertexColors:true,roughness:.88,metalness:0});
const C = {
  meadow:'#91aa77', grass:'#82a56c', lawn:'#92af74', lawn2:'#8aa86f', grassDark:'#71935f',
  asphalt:'#59696c', curb:'#c1bbab', paving:'#ddd2b9', path:'#e5ceab', roadPaint:'#e9dab3',
  wood:'#805e46', woodLight:'#b98a5e', trim:'#f1e8d4', pane:'#466d80', paneLight:'#6c9da3',
  metal:'#506a61', copper:'#bd7956', foliage:['#20886e','#4eb772','#8cca53','#f0b251'],
  blossom:['#d88982','#edc58f','#f0dfb9','#dfafad'],
};
function hash(x,z){return (Math.imul(x+101,73856093)^Math.imul(z+101,19349663))>>>0}
function batch(){
  const p=[],n=[],cl=[],idx=[],pos=new T.Vector3(),nor=new T.Vector3(),scale=new T.Vector3(),off=new T.Vector3(),q=new T.Quaternion(),rot=new T.Euler(),matrix=new T.Matrix4(),normalMatrix=new T.Matrix3(),col=new T.Color();
  function add(geo,c,x,y,z,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0){
    off.set(x,y,z);scale.set(sx,sy,sz);q.setFromEuler(rot.set(rx,ry,rz));matrix.compose(off,q,scale);normalMatrix.getNormalMatrix(matrix);col.set(c);
    const base=p.length/3,pa=geo.getAttribute('position'),na=geo.getAttribute('normal');
    for(let i=0;i<pa.count;i++){pos.fromBufferAttribute(pa,i).applyMatrix4(matrix);nor.fromBufferAttribute(na,i).applyMatrix3(normalMatrix).normalize();p.push(pos.x,pos.y,pos.z);n.push(nor.x,nor.y,nor.z);cl.push(col.r,col.g,col.b)}
    if(geo.index){for(let i=0;i<geo.index.count;i++)idx.push(base+geo.index.getX(i))}else for(let i=0;i<pa.count;i++)idx.push(base+i);
  }
  return {
    box:(...a)=>add(G.box,...a),ell:(...a)=>add(G.sphere,...a),ellLow:(...a)=>add(G.lowSphere,...a),cyl:(...a)=>add(G.cylinder,...a),cone:(...a)=>add(G.cone,...a),roofEnd:(...a)=>add(G.prism,...a),ring:(...a)=>add(G.ring,...a),
    mesh(){if(!idx.length)return null;const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('normal',new T.Float32BufferAttribute(n,3));geo.setAttribute('color',new T.Float32BufferAttribute(cl,3));geo.setIndex(idx);geo.computeBoundingBox();geo.computeBoundingSphere();const m=new T.Mesh(geo,material);m.receiveShadow=true;return m;},
  };
}
function attach(group,b,{x=0,z=0,action=null,cast=false}={}){const m=b.mesh();if(!m)return null;m.position.set(x,0,z);m.castShadow=cast;if(action)m.userData.cityAction=action;group.add(m);return m}
function offsetBatch(b,x,z){return Object.fromEntries(['box','ell','cyl','cone','roofEnd','ring'].map(key=>[key,(c,px,y,pz,...rest)=>b[key](c,x+px,y,z+pz,...rest)]))}
function path(b,x,z,w,d,c=C.path,y=.155){b.box(c,x,y,z,w,.025,d)}
function groundDisc(b,c,x,z,r,y=.15){b.cyl(c,x,y,z,r,.045,r)}
function shrubs(b,x,z,s=.55){b.ell(C.foliage[1],x,.22+s*.18,z,s,.31+s*.15,s*.8);b.ell(C.foliage[2],x+.22*s,.28+s*.2,z-.19*s,s*.65,.34,s*.6)}
function flowerbed(b,x,z,w=.9,d=.6){b.box('#ab926b',x,.13,z,w,.1,d);b.box('#796947',x,.19,z,w-.10,.035,d-.10);for(let i=0;i<5;i++){let px=x+(i-2)*w*.16,pz=z+(i%2?-.17:.13)*d;b.ell('#74a16b',px,.27,pz,.10,.10,.09);b.ell(C.blossom[i%4],px,.34,pz,.095,.065,.095)}}
function tree(b,x,z,s=1,seed=0){const f=C.foliage;groundDisc(b,C.grassDark,x,z,.78*s,.14);b.cyl(C.wood,x,.82*s,z,.14*s,1.62*s,.14*s);b.cyl(C.wood,x-.17*s,1.17*s,z,.085*s,.65*s,.085*s,0,0,-.47);b.ell(f[seed%4],x,1.88*s,z,.72*s,.84*s,.67*s);b.ell(f[(seed+1)%4],x-.43*s,1.65*s,z+.13*s,.54*s,.57*s,.51*s);b.ell(f[(seed+2)%4],x+.45*s,1.75*s,z+.04*s,.54*s,.64*s,.54*s);b.ell(f[(seed+3)%4],x-.1*s,2.29*s,z-.14*s,.49*s,.48*s,.46*s)}
function pine(b,x,z,s=1){groundDisc(b,C.grassDark,x,z,.70*s,.14);b.cyl(C.wood,x,.75*s,z,.115*s,1.5*s,.115*s);b.cone('#56816b',x,1.38*s,z,.68*s,1.38*s,.68*s);b.cone('#658f75',x,1.96*s,z,.58*s,1.32*s,.58*s);b.cone('#7eaa84',x,2.49*s,z,.43*s,1.05*s,.43*s)}
function lamp(b,x,z){b.cyl(C.metal,x,.19,z,.19,.14,.19);b.cyl(C.metal,x,1.15,z,.046,1.96,.046);b.cyl(C.metal,x,2.12,z,.16,.17,.16);b.cyl('#e9d8ac',x,2.28,z,.125,.26,.125);b.cone(C.metal,x,2.53,z,.23,.22,.23)}
function bench(b,x,z,angle=0){const p=(dx,dy,dz)=>[x+dx*Math.cos(angle)+dz*Math.sin(angle),dy,z-dx*Math.sin(angle)+dz*Math.cos(angle)];for(let x2 of [-.55,.55]){b.box(C.metal,...p(x2,.35,0),.10,.49,.49,0,angle,0);b.box(C.metal,...p(x2,.67,-.22),.10,.65,.09,0,angle,0)}for(let z2 of [-.16,0,.16])b.box(C.woodLight,...p(0,.61,z2),1.55,.075,.14,0,angle,0);for(let y of [.79,.96])b.box(C.woodLight,...p(0,y,-.24),1.55,.12,.07,0,angle,0)}
function fence(b,x,z,w,d,c='#e3d5b6'){for(let i=0;i<=4;i++)for(let side of [-1,1]){let xx=x+side*w/2,zz=z-d/2+i*d/4;b.box(c,xx,.40,zz,.095,.72,.095)}for(let side of [-1,1]){b.box(c,x+side*w/2,.32,z,.055,.09,d);b.box(c,x+side*w/2,.54,z,.055,.08,d)} }
function facade(b,x,z,y,w,h,angle=0,accent=C.trim){const part=(color,dx,dy,dz,sx,sy,sz)=>b.box(color,x+dx*Math.cos(angle)+dz*Math.sin(angle),y+dy,z-dx*Math.sin(angle)+dz*Math.cos(angle),sx,sy,sz,0,angle,0);part(accent,0,0,.02,w+.16,h+.16,.12);part(C.pane,0,0,.091,w,h,.055);part(C.paneLight,-w*.19,h*.17,.125,w*.50,h*.45,.025);part(accent,0,0,.145,.045,h,.035);part(accent,0,0,.145,w,.045,.035);part('#d9c7aa',0,-h*.56,.11,w+.23,.10,.19)}
function door(b,x,z,y,w,h,accent){b.box(C.trim,x,y,z,w+.18,h+.12,.16);b.box(accent,x,y,z+.10,w,h,.075);b.box(C.paneLight,x,y+h*.24,z+.15,w*.65,h*.35,.04);b.ell('#cfb174',x+w*.31,y-.10,z+.18,.045,.045,.045)}
function paw(b,x,y,z,color,s=1){b.ell(color,x,y,z,s*.28,s*.20,.06);for(let i=0;i<4;i++)b.ell(color,x+(i-1.5)*s*.19,y+s*(i===0||i===3?.25:.32),z,s*.095,s*.12,.05)}
function pond(b,terrain,x,z,r){groundDisc(terrain,'#a9aa90',x,z,r+.22,.16);b.cyl('#c4bba3',x,.23,z,r+.09,.16,r+.09);b.cyl('#588b95',x,.325,z,r-.12,.04,r-.12);b.cyl('#75adb0',x,.35,z,r*.72,.024,r*.72);b.cyl('#aacac2',x-.08*r,.365,z+.05*r,r*.39,.018,r*.50);for(let i=0;i<5;i++){const a=i*2.39;let xx=x+Math.cos(a)*r*.7,zz=z+Math.sin(a)*r*.64;b.ell('#719b76',xx,.39,zz,.17,.035,.14);if(i%2===0)b.ell('#e8a8a5',xx,.44,zz,.075,.06,.075)}}
// Editable urban centre: the old archived model is not instantiated. The
// authoritative site coordinates and active base streets come from streets.js.
// Stable logical plot IDs and six interior destinations are still the same.
const CORE_ACTION={player:'home',home2:'home2',park:'park',shop:'shop',vet:'vet',hotel:'hotel'};
const CORE_LABEL={player:'Дом 1',home2:'Дом 2',park:'Парк',shop:'Магазин',vet:'Ветклиника',hotel:'Зоогостиница'};
const CITY_PALETTE=[['#ffd49e','#4378a3','#e57853'],['#fbeada','#4080aa','#22a6ad'],['#badfee','#42699c','#5686c4'],['#ffb497','#377293','#ffeacf'],['#eadbff','#51689b','#9867bb']];
const CORE_BOUNDS=new T.Box3(new T.Vector3(-11.5,0,-12.8),new T.Vector3(11.5,7.2,12.8));
export function townPlotPosition(p){return position(p)}
function footprintRect(x,z,w,d){return {minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2}}
function urbanWindow(b,x,z,y,w,h,a,c=C.pane){const f=(color,dx,dy,dz,sx,sy,sz)=>b.box(color,x+dx*Math.cos(a)+dz*Math.sin(a),y+dy,z-dx*Math.sin(a)+dz*Math.cos(a),sx,sy,sz,0,a,0);f('#d7d3c8',0,0,.03,w+.09,h+.09,.08);f(c,0,0,.08,w,h,.04);f('#899ea3',-w*.17,h*.15,.111,w*.43,h*.43,.025);f('#c9c9bd',0,0,.125,.036,h,.025)}
function apartment(b,t,p,seed,lite){
 const [stone,glass,accent]=CITY_PALETTE[seed%CITY_PALETTE.length],floors=3+(seed%4)+(Math.min(3,Math.max(1,p.level||1))-1),floorH=.74,H=floors*floorH+.36,W=5.00+(seed%2)*.52,D=4.30,Z=-.65,front=Z+D/2;
 // A stepped massing and roof plant room, regular windows/balconies, no
 // pitched cottage roofs. Heights roughly 3.3–6.3m match the compact core.
 t.box('#818b87',.34,.159,Z-.25,W+.65,.025,D+.52);path(t,0,front+(4.75-front)*.5,1.54,4.75-front,'#c6c7bc',.17);
 b.box('#979992',0,.23,Z,W+.14,.18,D+.15);b.box(stone,0,.30+H/2,Z,W,H,D);b.box('#d4d1c7',0,H+.34,Z,W+.17,.17,D+.13);b.box('#777f80',0,H+.44,Z,W-.12,.08,D-.12);
 for(let side of [-1,1]){b.box(accent,side*(W/2-.09),.30+H/2,Z,.18,H,D+.13);b.box('#d5d2c8',side*(W/2+.055),H+.50,Z,.10,.26,D+.07)}
 b.box('#c6c7bb',0,H+.50,Z+D*.50,W+.09,.26,.10);b.box('#c6c7bb',0,H+.50,Z-D*.50,W+.09,.26,.10);
 b.box('#a8aaa4',W*.21,H+.69,Z-.70,1.25,.58,1.26);b.box('#6d7d80',W*.21,H+1.01,Z-.70,1.36,.08,1.37);
 door(b,0,front+.03,.82,.82,1.10,'#758d8e');b.box('#bdbdb3',0,1.45,front+.38,1.42,.12,.86);b.box('#8e9690',0,.18,front+.18,1.46,.14,.48);
 for(let i=0;i<floors;i++){
  const y=.66+i*floorH;
  for(let x of [-1.72,-.64,.64,1.72]){
   if(i===0&&Math.abs(x)<.7)continue;
   if(lite)b.box(glass,x,y,front+.03,.67,.42,.07);else urbanWindow(b,x,front+.02,y,.66,.43,0,glass);
  }
  for(let side of [-1,1])for(let z of [-1.68,.28]){
   if(lite)b.box(glass,side*(W/2+.04),y,Z+z,.07,.43,.67);else urbanWindow(b,side*W/2,Z+z,y,.66,.43,side*Math.PI/2,glass);
  }
  if(!lite&&i>0){b.box('#b9bdb9',1.15,y-.23,front+.32,2.08,.105,.59);b.box('#839b9b',1.15,y+.02,front+.62,2.08,.39,.07);b.box('#d5d7cb',1.15,y+.24,front+.65,2.08,.065,.07);if(i%2===0)b.box('#b8a694',1.87,y-.02,front+.43,.28,.30,.23)}
  if(i>0)b.box(accent,0,y-.34,Z,W+.04,.05,D+.05);
 }
 // Urban planters and seating instead of private gardens/cottage fences.
 if(lite){b.box('#b5b8ad',-3.48,.22,2.76,.86,.17,.70);b.cone('#729582',-3.48,.85,2.76,.35,1.1,.35)}
 else{b.box('#b5b8ad',-3.28,.22,2.60,1.32,.17,.72);shrubs(b,-3.28,2.60,.51);bench(b,2.65,3.36);lamp(b,-3.6,3.60);tree(b,3.61,-3.17,.76,seed%4)}
 if(p.resident?.pet){const cat=p.resident.pet.species==='cat',c=seed%2?'#ad805d':'#d5b28b';let x=2.4,z=3.89;b.ellLow(c,x,.41,z,.24,.23,.31);b.ellLow(c,x,.65,z+.19,.20,.22,.20);for(let side of [-1,1]){if(cat)b.cone(c,x+side*.13,.86,z+.19,.08,.23,.08);else b.box('#987258',x+side*.18,.63,z+.17,.12,.21,.10,0,0,side*.30)}}
 return {labelY:H+1.25,blocked:footprintRect(0,Z+.24,W+.22,D+.56)};
}
function serviceSite(b,p,seed,lite){
 const tint={clinic:'#ef586d',inn:'#9b74e7',market:'#ff943b',nursery:'#15bbc1',hall:'#4082dc'}[p.kind];
 if(p.kind==='avenue'){
  if(p.x===0)for(const side of [-1,1])b.box('#495e76',side*8.5,.19,0,7,.08,2.7);
  for(const angle of [0,Math.PI/2]){
   b.box('#495e76',0,.19,0,2.7,.08,10.06,0,angle,0);
   for(const side of [-1,1]){
    b.box('#f5ddaa',side*3,.20,side*3,3.3,.09,3.3,0,angle,0);
    for(let i=2;i<5;i++)b.box('#fff2c7',angle?side*i:0,.237,angle?0:side*i,.07,.012,.55,0,angle,0);
   }
  }
  return null;
 }
 if(p.kind==='garden'){
  path(b,0,0,9,.95);path(b,0,0,.95,9);
  groundDisc(b,'#ffecbd',0,0,1.8,.22);groundDisc(b,'#28b6df',0,0,1.56,.26);
  b.cyl('#adfaff',0,.59,0,.12,.7,.12);
  for(const i of [-1,1]){bench(b,i*2.7,1.1);for(const j of [-1,1])tree(b,i*2.7,j*3,1,(seed+j+5)%4)}
  return {labelY:2,blocked:footprintRect(0,0,3.2,3.2)};
 }
 const h=(p.kind==='inn'?4:p.kind==='hall'?5:2)+Math.min(3,p.level-1);
 b.box('#fff1d2',0,.2+h/2,-.55,5.6,h,4.2);
 b.box(tint,0,h+.25,-.55,5.94,.26,4.5);
 b.box('#43647f',0,h+.42,-.55,5.34,.1,3.9);
 for(let y=1;y<h;y++)for(const side of [-1,1]){
  b.box('#469bc7',side*1.72,y,1.6,1.45,.65,.1);
  b.box('#4188af',side*2.82,y,-.55,.09,.65,3.25);
  b.box(tint,side*1.72,y-.36,1.68,1.63,.08,.28);
 }
 door(b,0,1.61,.91,1,1.29,'#254269');
 b.box(tint,0,1.75,2,2,.14,.95);
 if(p.kind==='clinic'){b.box(tint,0,h+.94,1.45,1.07,.35,.22);b.box(tint,0,h+.94,1.45,.35,1.07,.22)}
 else if(p.kind==='hall'){for(const x of [-2,-1,1,2])b.cyl('#fff7df',x,h/2+.24,1.94,.16,h,.16);b.cyl('#fff5cc',0,h+.96,0,.81,1.17,.81);b.cone(tint,0,h+2,0,.99,1,.99)}
 else if(!lite)paw(b,0,h+.82,1.52,tint,1.45);
 path(b,0,3.3,1.45,3,'#ffdda0',.18);
 return {labelY:h+1,blocked:footprintRect(0,-.55,5.9,4.4)};
}


// Separate, original high-rise architectural kits for the six permanent
// addresses. All of this geometry belongs to one editable plot, never to a
// monolithic mesh. The +Z side is the street entrance; rotation follows door.
const coreAngle=p=>siteAngle(p);
function coreParcel(b,kind){
 // A compact 5.6×7.5m urban plot; the front avenue and pedestrian access
 // remain clear around the central street. The plot moves with its building.
 b.box('#9d9e92',0,.035,0,5.17,.09,6.75);b.box('#d7c9ad',0,.112,0,5.04,.065,6.64);
 b.box(kind==='park'?'#8eb878':'#a5b894',0,.151,-.45,4.88,.035,5.65);
 path(b,0,2.82,1.72,2.74,'#e2d2b6',.18);
 for(const x of [-2.18,2.18]){b.box('#b6aa91',x,.183,2.68,.64,.075,1.24);b.box('#819b76',x,.228,2.68,.55,.06,1.15);b.ellLow('#9bbd83',x,.40,2.44,.28,.23,.27);b.ellLow('#759f72',x,.38,2.92,.29,.21,.26)}
}
function stripeWindow(b,x,z,y,w,h,angle,glass){const f=(c,dx,dy,dz,sx,sy,sz)=>b.box(c,x+dx*Math.cos(angle)+dz*Math.sin(angle),y+dy,z-dx*Math.sin(angle)+dz*Math.cos(angle),sx,sy,sz,0,angle,0);f('#c7c7ba',0,0,.012,w+.08,h+.07,.07);f(glass,0,0,.061,w,h,.045);f('#84a8b4',-w*.19,h*.15,.089,w*.30,h*.53,.024);f('#dad5c5',0,0,.098,.041,h,.028)}
function windowRows(b,body,glass,accent,{floors,W,D,Z,H,style=0}){
 const story=(H-.28)/floors,front=Z+D/2,back=Z-D/2;
 for(let i=1;i<floors;i++){
  const y=.58+i*story;
  for(const side of [-1,1])for(const x of [-1.42,-.48,.48,1.42])stripeWindow(b,side*x,side===1?front:back,y,.62,Math.min(.46,story*.61),side===1?0:Math.PI,glass);
  for(const side of [-1,1])for(const z of [-1.12,.12,1.17])stripeWindow(b,side*W/2,Z+z,y,.61,Math.min(.45,story*.60),side*Math.PI/2,glass);
  // Deep balcony shadows and slim glass railings, not solid painted squares.
  if(style===0||style===2){b.box('#a5a6a0',1.04,y-.29,front+.235,1.59,.085,.43);b.box('#416f84',1.04,y-.13,front+.43,1.55,.27,.055);b.box('#d9dacf',1.04,y+.04,front+.46,1.61,.045,.045)}
  if(style!==1)b.box(body,0,y-.37,Z,W+.035,.07,D+.035);
 }
 for(const side of [-1,1])b.box(accent,side*(W/2-.07),.33+H/2,Z,.13,H,D+.045);
}
function roofDetails(b,W,D,Z,H,accent,variant){
 b.box('#ded8c6',0,H+.37,Z,W+.10,.15,D+.10);b.box('#758693',0,H+.46,Z,W-.09,.045,D-.09);
 for(const x of [-W/2,W/2])b.box('#c8c8bc',x,H+.56,Z,.09,.22,D+.08);
 for(const z of [Z-D/2,Z+D/2])b.box('#c8c8bc',0,H+.56,z,W+.08,.22,.09);
 b.box('#c0bbac',W*.19,H+.73,Z-.69,1.10,.46,1.02);b.box(accent,W*.19,H+.985,Z-.69,1.15,.08,1.07);
 for(let i=0;i<3;i++){let x=-W*.22+i*.33;b.box('#667886',x,H+.54,Z-.51,.26,.16,.46);b.box('#a7bdc1',x,H+.64,Z-.51,.28,.035,.48)}
 if(variant===1){b.box('#8aa2ad',-.50,H+.48,Z+1.14,1.76,.055,.89);b.box('#bfcdd0',-.50,H+.54,Z+1.14,1.72,.05,.83);b.box('#809a7c',1.30,H+.58,Z+1.10,.48,.18,.49)}
}
function coreTower(b,p){
 const kind=p.kind,level=Math.min(4,Math.max(1,p.level||1)),home=kind==='player'||kind==='home2';
 const specs={player:['#e4ca9e','#386c8e','#b76648',6,0],home2:['#ccd8d4','#3c7b93','#668f86',7,1],shop:['#efdbc1','#487a91','#c38b47',4,1],vet:['#e2e7dc','#4c8c9a','#d97069',4,2],hotel:['#decfbe','#486780','#9e7656',6,2]};
 const [stone,glass,accent,baseFloors,style]=specs[kind],floors=baseFloors+level-1,story=.75,H=floors*story+.28,W=4.55,D=4.35,Z=-.72,front=Z+D/2;
 coreParcel(b,kind);
 // Ground floor façade and recessed side volumes on a stone plinth.
 b.box('#8e9288',.11,.191,Z-.13,W+.37,.055,D+.39);b.box('#a7aa9e',0,.25,Z,W+.10,.13,D+.12);
 b.box(stone,0,.32+H/2,Z,W,H,D);
 b.box(style===1?'#b4c7c7':'#d0bfaa',0,.75,Z,W+.07,.96,D+.06);
 b.box(accent,0,1.26,Z,W+.12,.12,D+.10);
 windowRows(b,stone,glass,accent,{floors,W,D,Z,H,style});
 // Ground-level recessed entrance, side glazing, sheltered sidewalk canopy.
 for(const x of [-1.43,1.43]){stripeWindow(b,x,front,.83,1.11,.85,0,glass);b.box('#c0b6a1',x,.35,front+.05,1.24,.16,.17)}
 for(const side of [-1,1])for(const z of [-1.03,1.03])stripeWindow(b,side*W/2,Z+z,.83,1.10,.81,side*Math.PI/2,glass);
 door(b,0,front+.02,.88,.82,1.20,home?'#6b8f86':'#597f8f');
 b.box('#aeb4ae',0,1.58,front+.32,1.68,.095,.66);b.box(accent,0,1.65,front+.35,1.72,.054,.71);
 for(const x of [-.71,.71])b.box('#708487',x,.86,front+.60,.075,1.42,.075);
 b.box('#c7baa3',0,.19,front+.30,1.52,.13,.56);b.box('#e7d4b5',0,.255,front+.13,1.36,.09,.31);
 // A vertical accent and contrasting rooftop service structures make each
 // address recognisable even when the camera is in city overview.
 if(home){
  const x=kind==='player'?-.97:1.04,bw=.94;
  b.box(accent,x,H/2+.31,front+.076,bw,H-.18,.075);
  for(let i=1;i<floors;i++)b.box(glass,x,.55+i*story,front+.126,.48,.41,.065);
  b.box('#d7c3a2',0,1.80,front+.055,.53,.32,.11);paw(b,0,1.75,front+.135,'#805b49',.40);
 }else if(kind==='vet'){
  b.box('#f1efdf',0,1.99,front+.09,1.04,.54,.11);b.box('#cf665f',0,1.99,front+.17,.14,.38,.06);b.box('#cf665f',0,1.99,front+.17,.38,.14,.06);
  b.box('#cf665f',0,H+.85,Z+D*.33,.24,.68,.13);b.box('#cf665f',0,H+.85,Z+D*.33,.68,.24,.13);
 }else if(kind==='shop'){
  b.box('#d8a56b',0,1.96,front+.07,2.34,.45,.14);
  // Geometric bag sign and a restrained striped awning above the shopfront.
  b.box('#f6e3b7',0,1.93,front+.17,.33,.24,.075);b.box('#f6e3b7',-.12,2.10,front+.17,.05,.13,.065);b.box('#f6e3b7',.12,2.10,front+.17,.05,.13,.065);b.box('#f6e3b7',0,2.16,front+.17,.28,.044,.065);
  for(let i=0;i<7;i++)b.box(i%2?'#f3e2bf':'#ad7759',(i-3)*.50,1.52,front+.36,.50,.08,.68,-.17);
 }else{
  b.box('#b38e69',0,H-.36,front+.075,1.46,.49,.11);paw(b,0,H-.42,front+.16,'#f5ddb0',.62);
  for(const x of [-1.92,1.92])b.box('#a28c76',x,H/2+.31,front+.04,.17,H-.08,.12);
 }
 roofDetails(b,W,D,Z,H,accent,style);
 // Entrance extension is added once by entrancePath; avoid overlapping
 // coplanar courtyard paving from a second path.
 return {labelY:H+1.0,blocked:[footprintRect(0,Z+.06,W+.20,D+.42)]};
}
function corePark(b,p){
 coreParcel(b,'park');b.box('#86ab74',0,.161,-.5,4.90,.045,5.55);path(b,0,.10,1.04,5.80,'#dbcbab',.20);path(b,0,-.52,4.76,1.04,'#dbcbab',.20);
 // A genuine small square, with a pond/fountain, benches and foliage. Only
 // solid objects are obstacles; the cross paths and lawn remain walkable.
 groundDisc(b,'#ded0ae',0,-.70,1.22,.24);b.cyl('#8fada8',0,.30,-.70,1.09,.18,1.09);b.cyl('#4aa9b7',0,.408,-.70,.88,.035,.88);b.cyl('#b6d4cb',0,.67,-.70,.09,.49,.09);b.ellLow('#c9ebe0',0,.92,-.70,.16,.13,.16);
 for(const [x,z,s] of [[-1.98,-2.54,.88],[1.93,-2.52,.82],[-1.93,1.25,.72],[1.98,1.28,.72]])tree(b,x,z,s,(Math.round(x+3)*2+Math.round(z+4))%4);
 bench(b,-1.65,-.64,Math.PI/2);bench(b,1.65,-.64,-Math.PI/2);bench(b,-1.30,1.88,0);lamp(b,2.02,2.34);lamp(b,-2.02,2.34);
 for(const x of [-1.82,1.83])flowerbed(b,x,-1.72,.83,.53);
 return {labelY:2.42,blocked:[footprintRect(0,-.70,2.30,2.30),footprintRect(-1.65,-.64,.52,1.55),footprintRect(1.65,-.64,.52,1.55)]};
}
function entrancePath(b,p,q,angle,town){const door=siteDoor(p,town);if(!door||!Number.isFinite(door.x)||!Number.isFinite(door.z))return;const dx=door.x-q.x,dz=door.z-q.z,local={x:dx*Math.cos(angle)-dz*Math.sin(angle),z:dx*Math.sin(angle)+dz*Math.cos(angle)},a={x:0,z:3.22},vx=local.x-a.x,vz=local.z-a.z,d=Math.hypot(vx,vz);if(d<=1.25)return;const length=d-1.20;b.box('#d4bc96',a.x+vx/d*length/2,.208,a.z+vz/d*length/2,1.03,.024,length,0,Math.atan2(vx,vz),0)}
function worldBlocked(rect,x,z,angle){const corners=[[rect.minX,rect.minZ],[rect.minX,rect.maxZ],[rect.maxX,rect.minZ],[rect.maxX,rect.maxZ]].map(([a,b])=>[x+a*Math.cos(angle)+b*Math.sin(angle),z-a*Math.sin(angle)+b*Math.cos(angle)]);return {minX:Math.min(...corners.map(p=>p[0])),maxX:Math.max(...corners.map(p=>p[0])),minZ:Math.min(...corners.map(p=>p[1])),maxZ:Math.max(...corners.map(p=>p[1]))}}


function citySurround(b,radius){
 const halfX=(radius+1)*TOWN_SPACING,halfZ=(radius+.5)*TOWN_SPACING;
 // Continuous land, including the former inaccessible rectangle. No asphalt
 // is baked into this ground; edited/sold road segments are represented only
 // by the current authoritative road graph below.
 b.box('#9ed592',0,-.06,0,halfX*2+6,.12,halfZ*2+6);
 return new T.Box3(new T.Vector3(-halfX,0,-halfZ),new T.Vector3(halfX,9,halfZ));
}
function urbanParcel(b,x,z,lite){
 b.box('#a6a79e',x,.038,z,10.05,.13,10.05);b.box('#eddfc9',x,.104,z,9.86,.055,9.86);b.box('#8fc98a',x,.128,z,8.60,.044,8.60);
 // No baked road markings on the parcel edges: roads may be demolished.
 if(!lite)for(let i=-2;i<=2;i++){b.box('#b9bab0',x+i*1.57,.139,z-4.58,.025,.009,.62);b.box('#b9bab0',x+i*1.57,.139,z+4.58,.025,.009,.62)}
}
function homeEntranceSpawn(player,town){if(!player)return [-1.42,.14,1.35];const q=position(player),door=siteDoor(player,town);if(!door)return [q.x,.14,q.z+3];const dx=door.x-q.x,dz=door.z-q.z,d=Math.hypot(dx,dz);return d>1.42?[door.x-dx/d*1.42,.14,door.z-dz/d*1.42]:[door.x,.14,door.z]}
export function buildTownScene(state){
 const town=state?.town||{plots:[],frontages:[],roads:[],zones:[],radius:2},plots=town.plots||[],radius=Number.isInteger(town.radius)?gridRadius(town):2,group=new T.Group();group.name='Карамельный город';
 const core=CORE_BOUNDS.clone(),player=plots.find(p=>p.kind===(state?.house===1?'home2':'player')&&!p.removed),spawn=homeEntranceSpawn(player,town),focus=[0,1.0,0],distance=21,height=17.2,terrain=batch(),bounds=citySurround(terrain,radius),walkable=[],blocked=[],landmarks=[],coreLandmarks=[];
 for(const p of plots){
  if(p.removed||p.kind==='vacant'||p.kind==='avenue')continue;
  const q=position(p),{x,z}=q,action=`city:lot:${p.id}`,b=batch(),seed=hash(Math.round(x),Math.round(z)),lite=Math.max(Math.abs(x),Math.abs(z))>30;
  if(CORE_ACTION[p.kind]){
   const a=coreAngle(p),h=p.kind==='park'?corePark(b,p):coreTower(b,p);entrancePath(b,p,q,a,town);const m=attach(group,b,{x,z,action});
   m.rotation.y=a;m.name=`town-lot-${p.id}`;m.userData.plotId=p.id;m.userData.coreSite=true;m.userData.siteKind=p.kind;if(Math.abs(x)<11.5&&Math.abs(z)<12.8)core.max.y=Math.max(core.max.y,h.labelY);bounds.max.y=Math.max(bounds.max.y,h.labelY);
   for(const r of h.blocked||[])blocked.push(worldBlocked(r,x,z,a));
   const lm={label:CORE_LABEL[p.kind],position:[x,h.labelY,z],action:CORE_ACTION[p.kind],plotId:p.id};coreLandmarks.push(lm);landmarks.push(lm);
   continue;
  }
  if(Number.isFinite(p.wx)&&Number.isFinite(p.wz)&&p.door){
   const m=frontageMesh(group,{...p,x,z});m.name=`town-lot-${p.id}`;m.userData.plotId=p.id;blocked.push(footprintRect(x,z,5.6,5.6));landmarks.push({label:p.resident?.name||p.name||'Здание',position:[x,4.7,z],action,plotId:p.id});continue;
  }
  const t=offsetBatch(terrain,x,z);urbanParcel(terrain,x,z,lite);
  let y=1.25,label=p.resident?.name||p.name||'Здание';{const h=p.kind==='residence'?apartment(b,t,p,seed,lite):serviceSite(b,p,seed,lite);if(h){y=h.labelY;const r=h.blocked;blocked.push({minX:x+r.minX,maxX:x+r.maxX,minZ:z+r.minZ,maxZ:z+r.maxZ})}}
  const m=attach(group,b,{x,z,action});if(m){m.name=`town-lot-${p.id}`;m.userData.plotId=p.id}landmarks.push({label,position:[x,y,z],action,plotId:p.id});
 }
 const roadLayers=district(group,town,bounds,terrain,blocked);walkable.push(...roadLayers.meshes);
 const terrainMesh=attach(group,terrain);terrainMesh.name='town-ground';walkable.push(terrainMesh);
 const overviewSpan=Math.max(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z);
 return {ready:true,group,landmarks,coreLandmarks,coreBounds:core,bounds,walkBounds:bounds.clone(),walkY:.14,walkable,blocked,focus,distance,height,overviewDistance:overviewSpan*.73,overviewHeight:overviewSpan*.60,spawn,roadSegments:roadLayers.roadSegments};
}

// Full-size park is a separate playable scene, with unobstructed central lawn
// and scenic amenities kept away from the pet's default roaming area.
export function buildParkScene(){
 const group=new T.Group();group.name='Солнечный парк';const terrain=batch(),b=batch(),walkable=[];
 terrain.box(C.meadow,0,-.04,0,19,.12,19);terrain.box(C.lawn,0,.085,0,16,.12,16);terrain.ring(C.path,0,.17,0,5.1,5.1,1,-Math.PI/2);terrain.ring('#cbb494',0,.177,0,5.15,5.15,1,-Math.PI/2);terrain.ring(C.path,0,.184,0,5.04,5.04,1,-Math.PI/2);path(terrain,0,6.56,1.95,3.0,C.path,.16);path(terrain,-5.9,-.1,2.10,1.80,C.path,.16);path(terrain,0,-6.1,1.7,2.3,C.path,.16);
 // Recessed pond, cafe-like seating, timber pergola and low agility obstacles.
 pond(b,terrain,5.1,-2.8,1.60);tree(b,-5.6,-4.8,1.48,1);tree(b,5.8,4.6,1.32,2);tree(b,-5.7,4.9,1.31,0);tree(b,6.3,-5.14,1.18,3);pine(b,-7,-1.2,1.32);pine(b,7.10,1.0,1.18);tree(b,-1.0,-7.1,1.30,0);tree(b,3.6,-6.5,1.22,2);
 for(let x of [-2.22,2.22])for(let z of [-5.86,-7.25]){b.box(C.woodLight,x,1.22,z,.18,2.22,.18);b.box(C.wood,x,.23,z,.30,.17,.3)}for(let z of [-5.86,-7.25])b.box(C.wood,0,2.39,z,4.68,.20,.20);for(let x=-2.15;x<2.3;x+=.42)b.box('#c1a07c',x,2.54,-6.55,.13,.14,1.83);bench(b,0,-6.55,0);bench(b,-5.4,1.9,Math.PI/2);bench(b,5.4,2.20,-Math.PI/2);
 for(const [x,z] of [[-3.9,-5.15],[3.42,-5.55],[-5.5,-2.20],[5.6,1.16],[-3.26,5.05],[3.10,5.1]]){flowerbed(b,x,z,1.48,.67);shrubs(b,x+.6,z+.28,.62)}
 for(const [x,z] of [[-3.15,-4.20],[3.12,-4.24],[-4.97,2.10],[4.97,2.10],[-1.25,5.98],[1.25,5.98]])lamp(b,x,z);
 // A little agility course to the left of the path, with space for future gameplay.
 for(let i=0;i<3;i++){let x=-5.15-i*.48,z=-.36+i*.70;b.box('#9b7c63',x,.53,z,.11,.78,.11);b.box('#9b7c63',x+.92,.53,z,.11,.78,.11);b.box(i%2?'#b7a175':'#8dab90',x+.46,.82,z,.98,.13,.11)}
 for(let x of [-6.3,-5.05])b.cyl('#b18a60',x,.28,3.4,.38,.23,.38);b.box('#b8a23e',-5.67,.49,3.4,1.7,.10,.49,0,0,.06);
 // Entryway and short posts frame the playfield; the centre stays collision-free.
 for(const side of [-1,1]){b.box(C.woodLight,side*.99,1.05,7.58,.18,1.95,.18);b.box(C.wood,side*.99,.25,7.58,.28,.21,.28);b.cone(C.copper,side*.99,2.15,7.58,.21,.25,.21)}b.box(C.woodLight,0,2.03,7.58,2.14,.23,.15);b.box('#e3c6a2',0,1.82,7.60,.96,.32,.105);paw(b,0,1.79,7.70,'#8b6b58',.46);
 const base=attach(group,terrain);walkable.push(base);attach(group,b,{cast:true});const bounds=new T.Box3(new T.Vector3(-8,.02,-8),new T.Vector3(8,3.8,8));
 // The complete ring path and lawn are navigable, not just the central play patch.
 // Conservative footprints prevent paths through the pond, pergola, benches and
 // larger decorative objects. Small plant detail remains visual only.
 const footprint=(x,z,w,d)=>({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2});
 const blocked=[footprint(5.1,-2.8,3.48,3.48),footprint(0,-6.55,4.76,1.88),footprint(-5.4,1.9,.69,1.68),footprint(5.4,2.2,.69,1.68),footprint(-5.2,.48,2.10,2.18),footprint(-5.67,3.4,1.82,.82)];
 for(const [x,z] of [[-3.9,-5.15],[3.42,-5.55],[-5.5,-2.20],[5.6,1.16],[-3.26,5.05],[3.10,5.1]])blocked.push(footprint(x+.12,z+.08,1.88,.9));
 for(const [x,z] of [[-5.6,-4.8],[5.8,4.6],[-5.7,4.9],[6.3,-5.14],[-7,-1.2],[7.10,1.0],[-1.0,-7.1],[3.6,-6.5]])blocked.push(footprint(x,z,.58,.58));
 for(const [x,z] of [[-3.15,-4.20],[3.12,-4.24],[-4.97,2.10],[4.97,2.10],[-1.25,5.98],[1.25,5.98]])blocked.push(footprint(x,z,.42,.42));
 return {group,bounds,walkBounds:new T.Box3(new T.Vector3(-7.35,.14,-7.35),new T.Vector3(7.35,.14,7.35)),walkable,blocked,walkY:.15,landmarks:[{label:'Поиграть',position:[2.1,.70,1.34],action:'object:ball'}],focus:[0,.65,-.35],distance:15.5,height:8.4};
}
export function streetNetwork(town){return network(town).route}
export function addStreetLife(group,town,runtime=null,visuals=new Map(),blocked=[]){
 const land=landStream(group,town);
 const moving=[];
 const traffic=runtime||createResidentTraffic(town);
 if(runtime)syncResidentTraffic(traffic,town);
 const cars=new Map(),all=sites(town),lots=new Map(all.map(p=>[p.id,p]));
 const customRoads=custom(town),roadSegments=baseStreets(town).map(r=>({...r,halfWidth:(r.a.z===0&&r.b.z===0)?1.45:1.125})).concat(customRoads);
 const parkingObstacles=blocked.concat((town.zones||[]).map(p=>footprintRect(p.x,p.z,5.6,5.6)));
 function parkingSlot(prepared,state){
  const goal=lots.get(state.goalId),preferred=goal?position(goal):null;
  const occupied=[];for(const [id,v] of visuals)if(id!==state.id){if(v.parking)occupied.push(v.parking);if(v.endParking)occupied.push(v.endParking);if(v.startParking)occupied.push(v.startParking)}
  return findParkingPose(prepared,{segments:roadSegments,blocked:parkingObstacles,occupied,preferred,allowOtherSide:false,slot:hash(goal?.x||0,goal?.z||0)});
 }
 function initialParking(state){
  const hit=nearest(state.at,roadSegments);if(!hit||hit.d>.001)return null;
  const far=roadDistance(hit.a,state.at)>roadDistance(hit.b,state.at)?hit.a:hit.b;
  const path=prepareTrafficPath([far,state.at]);return path?parkingSlot(path,state):null;
 }
 let snapshots=residentTrafficSnapshot(traffic),byHome=new Map(),lastTime=null;
 function vehicle(color){
  const b=batch();b.box(color,0,.36,0,.8,.42,1.56);b.box('#345d80',0,.70,-.06,.7,.31,.89);b.box(color,0,.88,-.06,.76,.09,.93);
  for(const i of [-1,1])for(const j of [-1,1]){
   b.box('#253855',i*.37,.22,j*.47,.14,.29,.29);
   b.box(j>0?'#fff9b2':'#ff6251',i*.24,.39,j*.79,.2,.13,.04);
  }
  return attach(group,b);
 }
 function renderTraffic(dt){
  byHome=new Map(snapshots.map(state=>[state.homeId,state]));
  const active=new Set();
  for(const state of snapshots){
   if(!state.at)continue;
   const id=state.id;active.add(id);let record=cars.get(id);
   if(!record){
    const home=lots.get(state.homeId),color=['#ff7667','#f7be46','#38b9da','#fff8eb'][hash(home?.x||0,home?.z||0)%4];
    const car=vehicle(color);car.name='resident-car-'+id;
    record={car,lastPath:null,prepared:null};cars.set(id,record);
   }
   const car=record.car,base=state.at;
   let v=visuals.get(id);
   if(!v){v={x:base.x,z:base.z,angle:base.angle,lastPath:null,lastPhase:null,parking:null,startParking:null,endParking:null,new:true};visuals.set(id,v)}
   if(record.lastPath!==state.path){record.lastPath=state.path;record.prepared=state.path?.length>1?prepareTrafficPath(state.path):null}
   if(v.lastPath!==state.path){
    const leavingPark=['home','working','errand'].includes(v.lastPhase);
    v.startParking=leavingPark?v.parking:null;
    v.endParking=record.prepared?parkingSlot(record.prepared,state):null;
    v.lastPath=state.path;
   }
   if(state.parked){
    if(v.lastPhase!==state.phase||v.new)v.parking=record.prepared?v.endParking:initialParking(state);
   }else if(state.phase!=='stranded')v.parking=null;
   const dwellLength=state.phase==='working'?18:state.phase==='errand'?8:10,turnProgress=Math.max(0,Math.min(1,(dwellLength-(state.dwell||0))/1.4));
   const pose=state.parked&&v.parking?v.parking:record.prepared?(state.parked?trafficParkedPose(record.prepared,{end:'destination',terminalTurn:true,turnProgress}):trafficVisualPose(record.prepared,state.progress||0,{homeParking:v.startParking,destinationParking:v.endParking,terminalTurn:true})):null;
   const target=state.phase==='stranded'&&!v.new?v:pose&&Number.isFinite(pose.x)&&Number.isFinite(pose.z)&&Number.isFinite(pose.angle)?pose:{x:base.x+Math.cos(base.angle)*.55,z:base.z-Math.sin(base.angle)*.55,angle:base.angle};
   if(v.new){v.x=target.x;v.z=target.z;v.angle=target.angle;v.new=false}
   else if(dt>0){
    const dx=target.x-v.x,dz=target.z-v.z,d=Math.hypot(dx,dz),step=Math.min(d,dt*Math.max(5,(state.speed||0)+1.4));
    if(d>1e-6){v.x+=dx*step/d;v.z+=dz*step/d}
    const turn=Math.atan2(Math.sin(target.angle-v.angle),Math.cos(target.angle-v.angle));v.angle+=Math.max(-dt*3.8,Math.min(dt*3.8,turn));
   }
   v.lastPhase=state.phase;
   // The model's wheel bottoms are local +.075m. Rest them on the actual
   // elevated custom road or the lower original street, not in midair.
   const surfaceKey=Math.floor(v.x*2)+','+Math.floor(v.z*2);
   if(v.surfaceKey!==surfaceKey||v.surfaceRoads!==customRoads){v.surfaceKey=surfaceKey;v.surfaceRoads=customRoads;v.surfaceY=(nearest({x:v.x,z:v.z},customRoads)?.d??Infinity)<=1.1?.113:-.043}
   const targetY=state.parked&&v.parking? .065:v.surfaceY;
   if(!Number.isFinite(v.y))v.y=targetY;else if(dt>0)v.y+=(targetY-v.y)*Math.min(1,dt*8);
   car.position.set(v.x,v.y,v.z);car.rotation.y=v.angle;car.visible=true;
   Object.assign(car.userData,{cityAction:'city:lot:'+state.homeId,cityGoal:state.goal,residentId:id,travelPhase:state.phase,trafficPosition:{x:base.x,z:base.z},trafficSpeed:state.speed,trafficGoal:state.goalId});
  }
  for(const [id,rec] of cars)if(!active.has(id)){group.remove(rec.car);rec.car.geometry.dispose();cars.delete(id)}
  for(const id of visuals.keys())if(!active.has(id))visuals.delete(id);
 }
 renderTraffic(0);
 for(const p of all.filter(p=>p.resident).reverse().slice(0,20)){
  const {x,z}=position(p),b=batch(),seed=hash(p.x,p.z);
  b.cyl(['#fa865c','#5a7cff','#18aba3'][seed%3],0,.81,0,.19,.54,.19);
  b.ellLow('#ffcd98',0,1.25,0,.18,.21,.18);b.ellLow('#663b36',0,1.38,0,.2,.13,.2);
  for(const i of [-1,1])b.box('#354767',.09*i,.4,0,.12,.44,.14);
  b.ellLow('#c18145',.45,.39,.45,.16,.17,.27);b.ellLow('#ffe8ba',.45,.56,.67,.15,.15,.15);
  for(const i of [-1,1])b.cone('#965632',.45+.09*i,.71,.67,.066,.15,.066);
  const m=attach(group,b,{action:'city:lot:'+p.id});
  moving.push(t=>{const state=byHome.get(p.id);m.visible=!state||state.phase==='home'||!state.at;const a=t*.52+seed%9;const angle=p.angle||0,dx=Math.sin(a)*3.05,dz=p.door?3.5:4.46;
   m.position.set(x+Math.cos(angle)*dx+Math.sin(angle)*dz,.035*Math.abs(Math.sin(t*7)),z+Math.cos(angle)*dz-Math.sin(angle)*dx);m.rotation.y=angle+(Math.cos(a)>0?Math.PI/2:-Math.PI/2)});
 }
 let courier,journey,journeyPath;
 const advance=(time,focus={x:0,z:0})=>{
  const dt=lastTime===null?0:Math.min(.25,Math.max(0,time-lastTime));lastTime=time;
  land(focus);snapshots=stepResidentTraffic(traffic,dt);renderTraffic(dt);
  for(const move of moving)move(time);
  const job=town.delivery;
  if(job!==journey){
   if(courier){group.remove(courier);courier.traverse(m=>m.geometry?.dispose());courier=null}
   journey=job;journeyPath=job?prepareTrafficPath(job.path):null;
   if(job){
    const b=batch();
    ribbon(b,job.path,.30,.32,'#ffb229');
    const end=job.path.at(-1);
    b.cyl('#ff9944',end.x,.38,end.z,1,.16,1);
    courier=attach(group,b);
    const car=vehicle('#ff673b');
    car.scale.setScalar(1.15);courier.add(car);
    car.userData.cityAction='city:lot:'+job.homeId;
   }
  }
  if(!courier)return;
  const v=courier.children[0],progress=Math.max(0,Math.min(1,(Date.now()-job.start)/(job.finish-job.start)))*job.length;
  const at=trafficVisualPose(journeyPath,progress)||sampleRoute(job.path,progress);
  const surface=(nearest(at,customRoads)?.d??Infinity)<=1.1?.188:.032;
  v.position.set(at.x,surface-.075*1.15,at.z);v.rotation.y=at.angle;
 };
 advance.runtime=traffic;advance.status=homeId=>byHome.get(homeId)||null;advance.snapshot=()=>snapshots;
 return advance;
}

function ribbon(b,path,width,y,color,h=.035){
 for(let i=1;i<path.length;i++){
  const a=path[i-1],c=path[i],dx=c.x-a.x,dz=c.z-a.z;
  b.box(color,(a.x+c.x)/2,y,(a.z+c.z)/2,width,h,Math.hypot(dx,dz)+.015,0,Math.atan2(dx,dz),0);
 }
 for(const p of path)b.cyl(color,p.x,y,p.z,width/2,h,width/2);
}
function street(b,path,preview=false){
 ribbon(b,path,3.15,.095,preview?'#edffff':'#e5d7bf',.14);
 ribbon(b,path,2.25,.17,preview?'#00badb':'#43546d');
 let d=1;
 for(let i=1;i<path.length;i++){
  const a=path[i-1],c=path[i],dx=c.x-a.x,dz=c.z-a.z,len=Math.hypot(dx,dz);
  for(;d<len;d+=2.35)b.box('#ffedac',a.x+dx*d/len,.202,a.z+dz*d/len,.085,.018,.82,0,Math.atan2(dx,dz),0);
  d-=len;
 }
}
function frontageMesh(group,p,preview=false){
 const b=batch(),seed=hash(Math.round(p.x),Math.round(p.z));
 b.box(preview?'#00cdd3':'#e2d5b9',0,.06,0,6.6,.15,6.6);
 b.box('#95cd83',0,.143,0,6.2,.03,6.2);
 b.box('#e9d8bd',0,.15,4,1.3,.04,2.05);
 if(p.kind==='residence')apartment(b,b,p,seed,false);
 else serviceSite(b,p,seed,false);
 const m=attach(group,b,{x:p.x,z:p.z,action:'city:lot:'+p.id});
 m.rotation.y=p.angle;m.scale.set(.77,.85,.77);
 return m;
}
// Merge straight, contiguous collinear pieces purely for rendering. The
// source `roadSegments` remains the exact authoritative active segment set;
// no run may span a removed gap. This avoids a cylinder+box per six-metre
// segment and keeps the large-town GPU/CPU triangle budget manageable.
function baseRuns(segments){const groups=new Map(),out=[];for(const s of segments){const dx=s.b.x-s.a.x,dz=s.b.z-s.a.z,w=Number.isFinite(s.width)?s.width:2.25;let axis,key,fixed,a,b;if(Math.abs(dx)<.00001){axis='z';fixed=s.a.x;a=Math.min(s.a.z,s.b.z);b=Math.max(s.a.z,s.b.z)}else if(Math.abs(dz)<.00001){axis='x';fixed=s.a.z;a=Math.min(s.a.x,s.b.x);b=Math.max(s.a.x,s.b.x)}else{out.push({...s,width:w});continue}key=axis+':'+Math.round(fixed*100000)+':'+w;let row=groups.get(key);if(!row)groups.set(key,row={axis,fixed,w,parts:[]});row.parts.push([a,b])}for(const {axis,fixed,w,parts} of groups.values()){parts.sort((a,b)=>a[0]-b[0]);let [lo,hi]=parts[0];const emit=()=>out.push({a:axis==='x'?{x:lo,z:fixed}:{x:fixed,z:lo},b:axis==='x'?{x:hi,z:fixed}:{x:fixed,z:hi},width:w});for(const [a,b] of parts.slice(1)){if(a<=hi+.00001)hi=Math.max(hi,b);else{emit();lo=a;hi=b}}emit()}return out;}
function activeBaseRoad(b,s){
 const a=s.a,c=s.b,dx=c.x-a.x,dz=c.z-a.z,len=Math.hypot(dx,dz);if(len<.001)return;
 const width=Number.isFinite(s.width)?s.width:2.25,angle=Math.atan2(dx,dz),x=(a.x+c.x)/2,z=(a.z+c.z)/2;
 // Flat ends deliberately stop *exactly* where an active run ends. Rounded
 // fixed caps would extend over short deleted pieces of the old street.
 b.box('#d6c9ac',x,.001,z,width+.78,.016,len,0,angle,0);
 b.box('#43546d',x,.017,z,width,.029,len,0,angle,0);
 for(let d=1;d<len-.40;d+=2.35)b.box('#ffedac',a.x+dx*d/len,.037,a.z+dz*d/len,.065,.010,.72,0,angle,0);
}
function district(group,town,bounds,terrain,blocked){
 const {x,z}=extent(town),u=bounds.max.x,v=bounds.max.z;
 for(const side of [-1,1]){
  terrain.box('#94cd88',side*(x+u)/2,-.12,0,x-u,.22,2*z);
  terrain.box('#94cd88',0,-.12,side*(v+z)/2,2*u,.22,z-v);
 }
 bounds.max.x=x;bounds.min.x=-x;bounds.max.z=z;bounds.min.z=-z;
 const baseSegments=baseStreets(town).map(r=>({...r,a:{...r.a},b:{...r.b},layer:'base'}));const base=batch();for(const run of baseRuns(baseSegments))activeBaseRoad(base,run);const baseMesh=attach(group,base);if(baseMesh){baseMesh.name='town-base-roads';baseMesh.userData.roadLayer='base';baseMesh.userData.roadSegments=baseSegments}
 const b=batch(),customSegments=[];for(const r of town.roads||[]){street(b,r.path);for(let i=1;i<r.path.length;i++)customSegments.push({a:{...r.path[i-1]},b:{...r.path[i]},roadId:r.id,layer:'custom'});}
 if(town.roads?.length){
  const intersections=network(town).junctions;
  for(const p of intersections){
   if(!town.roads.some(r=>r.path.some((q,i)=>{
    if(!i)return false;
    const a=r.path[i-1],d=(x,y)=>Math.hypot(x.x-y.x,x.z-y.z);
    return d(p,a)+d(p,q)<d(a,q)+.001;
   })))continue;
   b.cyl('#43546d',p.x,.21,p.z,1.45,.035,1.45);
   b.cyl('#ffdc73',p.x,.237,p.z,.23,.025,.23);
  }
 }
 const customMesh=attach(group,b);if(customMesh){customMesh.name='town-custom-roads';customMesh.userData.roadLayer='custom';customMesh.userData.roadSegments=customSegments}
 for(const p of town.zones||[])if(!p.removed)constructionSite(group,p);
 for(const p of town.frontages||[])if(!p.removed){
  // Reserved addresses stay canonical plots, even when moved, so no duplicate
  // core buildings can appear here.
  const q=position(p),m=frontageMesh(group,{...p,x:q.x,z:q.z});m.name=`town-lot-${p.id}`;m.userData.plotId=p.id;blocked.push(footprintRect(q.x,q.z,5.6,5.6));
 }
 return {meshes:[baseMesh,customMesh].filter(Boolean),roadSegments:baseSegments.concat(customSegments)};
}
export function designLayer(tool){
 const group=new T.Group(),b=batch(),plan=tool.plan;
 if(tool.kind==='commute'){
  group.name='commute';ribbon(b,tool.route,.57,.37,'#37ccff');
  for(const p of [tool.route[0],tool.route.at(-1)])b.cyl('#ff974b',p.x,.4,p.z,.8,.2,.8);
 }else if(plan?.lots){
  for(const p of plan.lots)constructionSite(group,p,true);
 }else if(tool.kind==='avenue'||tool.kind==='edit'){
  if(tool.part)ribbon(b,tool.part.selected.path,2.52,.265,'#ff553f');
  if(plan?.path&&tool.part)ribbon(b,plan.path,1.98,.315,'#00c4da');
  else if(plan?.path)street(b,plan.path,true);
  for(const p of tool.points)b.cyl('#ffbd39',p.x,.35,p.z,.68,.26,.68);
 }else if(plan?.site){
  const p=plan.site;
  frontageMesh(group,{...p,level:1},true);
  b.cyl('#00f3f5',p.x,.19,p.z,4.2,.06,4.2);
  b.cyl('#ffbb38',p.door.x,.34,p.door.z,.58,.22,.58);
 }
 attach(group,b);
 return group;
}

function constructionSite(group,p,preview=false){
 const b=batch(),color=p.wait?'#f49947':p.kind==='market'?'#308aff':'#18bc82';
 b.box(color,0,.112,0,7,.13,7);
 b.box(preview?'#efffff':'#ffe5ad',0,.19,0,6.45,.06,6.45);
 b.box(color,0,.24,0,5.9,.05,5.9);
 for(const x of [-3.3,3.3])for(const z of [-3.3,3.3])b.box('#fff7db',x,.57,z,.16,1,.16);
 if(p.phase){
  b.box('#ead2b6',0,.42,0,5.4,.4,4.7);
  for(const x of [-2.5,0,2.5])for(const z of [-2,2])b.box('#e7c181',x,1.24,z,.24,1.6,.24);
  if(p.phase===2){
   for(const y of [2,3.45])b.box('#ffebc5',0,y,0,5.4,.22,4.7);
   for(const x of [-2.5,0,2.5])for(const z of [-2,2])b.box('#e7c181',x,2.72,z,.24,1.45,.24);
   b.box('#ffbf32',3,2.7,1,.33,5.3,.33);
   b.box('#ffbf32',1.25,5.28,1,6,.3,.3);
   b.box('#314c64',-.95,4.75,1,.07,1,.07);
   b.box('#f77736',-.95,4.2,1,.44,.28,.44);
  }
 }else{
  b.box('#fffbed',0,.29,0,.42,.05,2);
  b.box('#fffbed',0,.29,0,2,.05,.42);
 }
 const mesh=attach(group,b,{x:p.x,z:p.z});mesh.rotation.y=p.angle;
}

// Generate only the meadow tiles around the camera. Anchoring the details
// to the world coordinates gives the same landscape on every return visit.
export function landStream(group,town){
 const active=new Map(),roads=custom(town),parcels=[...town.zones||[],...town.frontages||[]];
 const size=48,margin=2,core=gridRadius(town)*12;
 let last='';
 return focus=>{
  const cx=Math.floor(focus.x/size),cz=Math.floor(focus.z/size);
  if(last===cx+','+cz)return;
  last=cx+','+cz;
  const keep=new Set();
  for(let i=cx-margin;i<=cx+margin;i++)for(let j=cz-margin;j<=cz+margin;j++){
   const key=i+','+j;keep.add(key);
   if(active.has(key))continue;
   const b=batch(),ox=i*size,oz=j*size;
   b.box('#94cd88',24,-.18,24,size,.26,size);
   for(let k=0;k<10;k++){
    const seed=hash(i*37+k,j*73-k),x=2+seed%44,z=2+(seed>>>9)%44;
    const p={x:ox+x,z:oz+z};
    if(Math.abs(p.x)<core+14&&Math.abs(p.z)<core+9)continue;
    if(roads.some(s=>project(p,s).d<3)||parcels.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<5.4))continue;
    const h=1.1+(seed%7)*.15;
    b.ellLow('#78b97a',x,.025,z,h*.72,.04,h*.55);
    b.cyl('#876454',x,.45,z,.1,1,.1);
    b.ellLow(C.foliage[seed%3],x,h*.75,z,h*.47,h*.58,h*.46);
    if(k%2===0)b.ellLow('#aed85d',x+.31,h*.91,z-.15,h*.36,h*.45,h*.39);
   }
   const mesh=attach(group,b,{x:ox,z:oz});mesh.name='meadow';active.set(key,mesh);
  }
  for(const [key,mesh] of active)if(!keep.has(key)){
   group.remove(mesh);mesh.geometry.dispose();active.delete(key);
  }
 };
}
