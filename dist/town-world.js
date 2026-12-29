import {sites,position,siteAngle,siteDoor,extent,gridRadius,network,sampleRoute,baseStreets,nearest,distance as roadDistance} from './streets.js?v=080';
import {createResidentTraffic,syncResidentTraffic,stepResidentTraffic,residentTrafficSnapshot,residentTrafficSignals} from './resident-traffic.js?v=080';
import {prepareTrafficPath,trafficVisualPose,findParkingPose,trafficParkedPose,isParkingPoseValid,trafficFootprintsOverlap} from './traffic-visual.js?v=080';
import {project,custom} from './streets.js?v=080';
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
  asphalt:'#45494a', curb:'#a7a59b', paving:'#c3c0b5', path:'#d4cbbb', roadPaint:'#e4e3da',
  wood:'#805e46', woodLight:'#b98a5e', trim:'#f1e8d4', pane:'#466d80', paneLight:'#6c9da3',
  metal:'#506a61', copper:'#bd7956', foliage:['#50764f','#63875a','#799762','#91a66e'],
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
    // Flat road tops/markings use two triangles, with optional deterministic vertex colors.
    quad(c,corners,y){const base=p.length/3;for(const point of corners){p.push(point.x,y,point.z);n.push(0,1,0);col.set(typeof c==='function'?c(point):c);cl.push(col.r,col.g,col.b)}for(const [a,d,e] of [[0,1,2],[2,1,3]]){const u=corners[a],v=corners[d],w=corners[e],up=(v.z-u.z)*(w.x-u.x)-(v.x-u.x)*(w.z-u.z);if(Math.abs(up)>1e-10)idx.push(base+a,base+(up>0?d:e),base+(up>0?e:d));}},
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
const CITY_PALETTE=[['#c7b9a5','#586e79','#8e7565'],['#c2c3bc','#647b83','#7b8782'],['#a98271','#485d69','#b7a99a'],['#cfcbba','#637985','#969083'],['#aab5b7','#4c6578','#778187']];
const CORE_BOUNDS=new T.Box3(new T.Vector3(-11.5,0,-12.8),new T.Vector3(11.5,7.2,12.8));
export function townPlotPosition(p){return position(p)}
function footprintRect(x,z,w,d){return {minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2}}
// Original palette and planar façade construction: glass sits behind a thin
// dark frame and projecting sill instead of bright rectangular stickers. The
// same geometry/vertex colours are readable by the WebGL and software paths.
function materialTone(hex,delta){const c=parseInt(hex.slice(1),16),n=[c>>16&255,c>>8&255,c&255].map(x=>Math.max(0,Math.min(255,x+delta)));return '#'+n.map(x=>x.toString(16).padStart(2,'0')).join('')}
function urbanWindow(b,x,z,y,w,h,a,glass,seed=0,lite=false){
 const f=(color,dx,dy,dz,sx,sy,sz)=>b.box(color,x+dx*Math.cos(a)+dz*Math.sin(a),y+dy,z-dx*Math.sin(a)+dz*Math.cos(a),sx,sy,sz,0,a,0);
 const pane=(seed%13===0&&!lite)?'#96988d':materialTone(glass,(seed%5-2)*5);
 if(lite){f(materialTone(pane,-7),0,0,.031,w,h,.040);return;} // distant glazing: one silhouette-preserving mesh bay
 f('#454b4d',0,0,.021,w+.105,h+.095,.050); // dark reveal around the glazing
 f(pane,0,0,.047,w,h,.026);
 f(materialTone(pane,18),-w*.24,h*.13,.064,w*.25,h*.68,.012); // restrained reflection strip
 f('#727877',0,0,.078,.032,h+.015,.029);
 if(seed%3===0)f('#7b807a',0,-h*.13,.078,w,.027,.029);
 f('#a5a39a',0,-h*.55,.064,w+.13,.046,.13); // sill and contact shadow
}
function urbanDoor(b,W,D,Z,baseH,glass,accent,kind){
 const front=Z+D/2,back=Z-D/2,h=.70,cy=.31+h/2;
 b.box('#555c5b',0,cy,front+.025,.96,h+.11,.065);b.box(glass,0,cy,front+.068,.84,h,.039);b.box('#8f9995',0,cy,front+.099,.036,h,.027);
 b.box('#b2afa4',0,cy-.025,front+.11,.65,.028,.035);b.box('#b3b3a6',0,.23,front+.12,1.20,.11,.39);
 const canopy=kind==='hotel'?1.0:.66;b.box('#4d5859',0,baseH+.245,front+.27,1.54,.085,canopy);b.box('#a8aaa0',0,baseH+.30,front+.28,1.58,.035,canopy+.04);
 for(const x of [-.66,.66])b.box('#7a817b',x,.70,front+.53,.055,.92,.055);
 // Back delivery/service door, partially recessed in a darker service base.
 b.box('#555d5c',-.79,.66,back-.029,.59,.79,.075);b.box('#8f9085',-.79,.66,back-.076,.47,.69,.038);
}
function balcony(b,x,y,z,w,stone,angle=0,lite=false){
 const part=(c,dx,dy,dz,sx,sy,sz)=>b.box(c,x+dx*Math.cos(angle)+dz*Math.sin(angle),y+dy,z-dx*Math.sin(angle)+dz*Math.cos(angle),sx,sy,sz,0,angle,0);
 part('#757c78',0,-.028,.19,w,.095,.40);part(stone,0,.033,.21,w,.040,.42);
 part('#758b8c',0,.155,.39,w-.07,.215,.048);part('#535e5e',0,.284,.41,w,.042,.050);
 if(!lite)for(const dx of [-w/2+.07,0,w/2-.07])part('#535d5a',dx,.154,.415,.036,.25,.040);
}
function roofPlant(b,x,y,z,w,d,variant){
 b.box('#656b63',x,y+.055,z,w,.11,d);b.box('#999a87',x,y+.124,z,w-.06,.04,d-.06);
 for(let i=0;i<3;i++)b.ellLow(i%2?'#687b61':'#819374',x+(i-1)*w*.27,y+.21,z+(i%2?.10:-.08)*d,.15,.12,.15);
}
function urbanRoof(b,top,accent,variant,lite=false){
 const {x,z,w,d,y}=top;
 const finish=['#888477','#62737a','#948674','#a6aaa2'][variant%4];b.box('#b8b8aa',x,y+.058,z,w+.08,.112,d+.08);b.box(finish,x,y+.124,z,w-.10,.032,d-.10);
 for(const dx of [-w/2,w/2])b.box('#a3a49a',x+dx,y+.211,z,.091,.20,d+.08);
 for(const dz of [-d/2,d/2])b.box('#a3a49a',x,y+.211,z+dz,w+.08,.20,.091);
 // Credible flat-roof elevator headhouse, vents, condenser and roof access.
 const px=x+(variant===1?-w*.14:w*.18),pz=z+(variant===2?d*.12:-d*.19),plantW=variant===3?1.32:.96;
 b.box('#b1afa0',px,y+.39,pz,plantW,.48,.91);b.box('#858980',px,y+.648,pz,plantW+.07,.05,.97);
 b.box('#6d7570',px,y+.40,pz+.468,.34,.27,.033);
 if(!lite){for(let i=0;i<3;i++){const xx=x-w*.28+i*.28;b.box('#777c74',xx,y+.22,z-d*.18,.22,.19,.40);b.box('#afb4ac',xx,y+.325,z-d*.18,.23,.028,.42);for(const off of [-.09,0,.09])b.box('#5f6761',xx+off,y+.343,z-d*.18,.024,.012,.29)}
  if(variant===1||variant===3){for(let i=0;i<2;i++){b.box('#596669',x-.66+i*.66,y+.25,z+.83,.59,.072,.66,-.15);b.box('#8297a0',x-.66+i*.66,y+.296,z+.83,.54,.021,.60,-.15);for(let q=-1;q<=1;q++)b.box('#acb5b0',x-.66+i*.66+q*.16,y+.312,z+.83,.012,.012,.55,-.15)}}
  else{roofPlant(b,x-.75,y+.13,z+1.06,1.21,.54,variant);if(variant===0)roofPlant(b,x+.70,y+.13,z+1.06,.77,.52,variant)}
  if(variant===2){b.cyl('#8e9487',x+w*.20,y+.80,z-d*.12,.036,.32,.036);b.box('#8f9c92',x+w*.20,y+.98,z-d*.12,.28,.037,.037)}
 }
}
function floorShape(W,D,Z,i,floors,variant,setback){
 let w=W,d=D,x=0,z=Z;
 if(setback&&i>=floors-setback){w-=variant===1?.82:variant===3?.58:variant===2?.42:.31;d-=variant===2?.69:variant===3?.55:.43;x=variant===1?-.16:variant===2?.12:0;z=Z-.16;}
 return {w,d,x,z};
}
function architecture(b,{W,D,Z,floors,stone,glass,accent,variant=0,setback=1,lite=false,kind='residence',seed=0}){
 // A taller ground storey and slightly recessed upper storeys produce actual
 // depth even in overhead view; windows follow the current floor footprint.
 const base=.30,groundH=.88,story=.73,H=groundH+(floors-1)*story;
 const plinth='#93968c';b.box(plinth,0,.23,Z,W+.10,.13,D+.10);
 let prev=null,top=null;
 for(let i=0;i<floors;i++){
  const f=floorShape(W,D,Z,i,floors,variant,setback),h=i===0?groundH:story,y=i===0?base:base+groundH+(i-1)*story,wall=i===0?materialTone(stone,-23):materialTone(stone,(seed+i*7)%5-2);
  b.box(wall,f.x,y+h/2,f.z,f.w,h-.005,f.d);
  // A recessed concrete floor seam and projecting stone spandrel reveal.
  if(i>0){b.box(materialTone(stone,-17),f.x,y+.027,f.z,f.w+.013,.042,f.d+.013);if(variant!==1)b.box(materialTone(stone,8),f.x,y+.085,f.z,f.w+.029,.038,f.d+.029)}
  const front=f.z+f.d/2,back=f.z-f.d/2,sideW=f.w/2,winY=y+h*.57;
  const count=i===0?3:lite?(variant===1?4:3):(variant===1?5:4),gap=f.w/(count+.65),windowW=i===0?Math.min(1.03,gap*.75):gap*(variant===1?.72:.63),windowH=i===0?.57:Math.min(.49,h*.66);
  for(let k=0;k<count;k++){
   const x=f.x+(k-(count-1)/2)*gap;
   if(i!==0||k!==Math.floor(count/2))urbanWindow(b,x,front,winY,windowW,windowH,0,glass,seed+i*31+k*7,lite);
   urbanWindow(b,x,back,winY,windowW,windowH,Math.PI,glass,seed+i*17+k+9,lite);
  }
  const sides=lite?(variant===1?3:2):(variant===1?4:3),sg=f.d/(sides+.9);
  for(const sign of [-1,1])for(let k=0;k<sides;k++){let z=f.z+(k-(sides-1)/2)*sg;urbanWindow(b,f.x+sign*sideW,z,winY,sg*.62,windowH,sign*Math.PI/2,glass,seed+i*23+k*3+sign+3,lite)}
  // Non-glazed stone/bricked piers create depth rather than a bright stripe.
  if(i>0&&!lite){for(const sign of [-1,1]){b.box(accent,f.x+sign*(f.w/2-.055),y+h/2,f.z,.085,h-.045,f.d+.025);if(variant===1)b.box('#7c8683',f.x+sign*(f.w*.25),y+h/2,front+.018,.047,h,.045)}}
  if(i>0&&!lite&&(kind==='player'||kind==='home2'||kind==='residence'||kind==='hotel'||kind==='inn')&&(variant!==1||i%2===0)){
   const bx=f.x+(i%3===0?-.80:.82),bw=variant===2?1.06:1.39;balcony(b,bx,y+.15,front,bw,materialTone(stone,-7),0,false);
   if(variant===0&&i%2!==0)balcony(b,f.x-.85,y+.15,back,1.22,materialTone(stone,-7),Math.PI,false);
  }
  if(prev&&prev.w>f.w+.10){
   // Genuine setback terrace on the exposed lower roof, with a fine railing.
   const dz=prev.z+prev.d/2-.07;
   b.box('#acae9f',prev.x,y-.012,dz,prev.w,.045,.19);
   b.box('#687772',prev.x,y+.135,dz,prev.w-.07,.048,.052);
   if(!lite){for(const sx of [-1,1])b.box('#687772',prev.x+sx*(prev.w/2-.08),y+.070,dz,.046,.16,.046);roofPlant(b,prev.x-prev.w*.29,y+.02,dz-.035,.53,.22,variant)}
  }
  prev=f;top={...f,y:y+h};
 }
 urbanDoor(b,W,D,Z,groundH,glass,accent,kind);urbanRoof(b,top,accent,variant,lite);
 return {H:base+H,roofY:top.y+.68};
}
function apartment(b,t,p,seed,lite){
 const [stone,glass,accent]=CITY_PALETTE[seed%CITY_PALETTE.length],variant=seed%4,floors=4+(seed%4)+(Math.min(3,Math.max(1,p.level||1))-1),W=5.00+(seed%2)*.52,D=4.30,Z=-.65,front=Z+D/2;
 t.box('#87917f',.22,.159,Z-.18,W+.49,.026,D+.42);path(t,0,front+(4.75-front)*.5,1.34,4.75-front,'#bab9aa',.17);
 const a=architecture(b,{W,D,Z,floors,stone,glass,accent,variant,setback:variant===2?2:1,lite,seed,kind:'residence'});
 // Low walls and planted entrance courts typical of a residential block.
 if(lite){b.box('#a5a598',-3.37,.22,2.76,.82,.17,.68);b.ellLow('#72896a',-3.37,.42,2.76,.31,.27,.30)}
 else{b.box('#b2afa0',-3.21,.22,2.59,1.16,.17,.71);shrubs(b,-3.21,2.59,.49);bench(b,2.55,3.35);lamp(b,-3.54,3.52);tree(b,3.51,-3.15,.76,seed%4);b.box('#a5a59b',2.97,.23,1.89,.38,.23,.47)}
 if(p.resident?.pet){const cat=p.resident.pet.species==='cat',c=seed%2?'#ac8264':'#c8af91';let x=2.4,z=3.89;b.ellLow(c,x,.41,z,.24,.23,.31);b.ellLow(c,x,.65,z+.19,.20,.22,.20);for(let side of [-1,1]){if(cat)b.cone(c,x+side*.13,.86,z+.19,.08,.23,.08);else b.box('#987258',x+side*.18,.63,z+.17,.12,.21,.10,0,0,side*.30)}}
 return {labelY:a.roofY+.48,blocked:footprintRect(0,Z+.24,W+.22,D+.56)};
}
function serviceSite(b,p,seed,lite){
 if(p.kind==='avenue')return null; // active road renderer owns all asphalt
 if(p.kind==='garden'){
  path(b,0,0,9,.95,'#d1cab7');path(b,0,0,.95,9,'#d1cab7');
  groundDisc(b,'#c7c2af',0,0,1.8,.22);groundDisc(b,'#6e9caa',0,0,1.56,.26);
  b.cyl('#bccdca',0,.59,0,.12,.7,.12);
  for(const i of [-1,1]){bench(b,i*2.7,1.1);for(const j of [-1,1])tree(b,i*2.7,j*3,1,(seed+j+5)%4)}
  return {labelY:2,blocked:footprintRect(0,0,3.2,3.2)};
 }
 const specs={clinic:['#d2d4cb','#557784','#a66e66',3,1],inn:['#bead9a','#536d7b','#877263',5,2],market:['#bdb6a8','#617781','#887c68',3,1],nursery:['#d4c7b1','#687e81','#89977d',2,0],hall:['#c5baa5','#5e747b','#8c8374',4,3]};
 const [stone,glass,accent,baseFloors,variant]=specs[p.kind]||specs.market,floors=baseFloors+Math.min(3,Math.max(0,(p.level||1)-1)),W=5.6,D=4.2,Z=-.55,front=Z+D/2;
 const a=architecture(b,{W,D,Z,floors,stone,glass,accent,variant,setback:floors>3?1:0,lite,seed,kind:p.kind});
 // Small, recognisable signs are recessed into the street façade, not floating
 // oversized symbols above the roofline.
 b.box('#535d5d',0,1.85,front+.05,1.94,.37,.10);b.box(accent,0,1.76,front+.125,1.82,.036,.04);
 if(p.kind==='clinic'){b.box('#d2d6cb',0,1.85,front+.13,.140,.27,.045);b.box('#d2d6cb',0,1.85,front+.13,.27,.140,.045)}
 else if(p.kind==='hall'){for(const x of [-1.65,-.55,.55,1.65])b.box('#a8a595',x,.88,front+.56,.18,1.23,.18);b.box('#bdb8a8',0,1.49,front+.50,4.18,.18,.79);b.box('#8c8d81',0,1.62,front+.50,4.20,.065,.82)}
 else if(!lite)paw(b,0,1.78,front+.14,'#d8d5c4',.39);
 path(b,0,3.3,1.42,3,'#b9b6a8',.18);
 return {labelY:a.roofY+.45,blocked:footprintRect(0,-.55,5.9,4.4)};
}

// Separate, original high-rise architectural kits for the six permanent
// addresses. All of this geometry belongs to one editable plot, never to a
// monolithic mesh. The +Z side is the street entrance; rotation follows door.
const coreAngle=p=>siteAngle(p);
function coreParcel(b,kind){
 // Existing editable 5.2×6.8m plot silhouette remains unchanged. Use subdued
 // concrete pavers, green courtyards and shadow-toned building thresholds.
 b.box('#9c9f95',0,.035,0,5.17,.09,6.75);b.box('#c8c5b7',0,.112,0,5.04,.065,6.64);
 b.box(kind==='park'?'#98a98b':'#a2ae97',0,.151,-.45,4.88,.035,5.65);
 path(b,0,2.51,1.12,1.68,'#bdbbb1',.18);
 for(const x of [-2.18,2.18]){b.box('#b0ad9f',x,.183,2.68,.64,.075,1.24);b.box('#8c987d',x,.228,2.68,.55,.06,1.15);b.ellLow('#95a987',x,.40,2.44,.28,.23,.27);b.ellLow('#718963',x,.38,2.92,.29,.21,.26)}
 // Thin pavement expansion joints at the edge of the real parcel.
 for(const x of [-1.60,-.80,.80,1.60])b.box('#b4b0a4',x,.151,3.05,.017,.009,.40);
}
function coreTower(b,p){
 const kind=p.kind,level=Math.min(4,Math.max(1,p.level||1));
 const specs={player:['#bba28b','#526a75','#907361',6,0],home2:['#b5c3c5','#486c7b','#74878a',7,1],shop:['#c8c1b1','#566d78','#8e8171',4,3],vet:['#d8ded9','#5b7880','#9a827b',4,1],hotel:['#b59b83','#506572','#8c7261',6,2]};
 const [stone,glass,accent,baseFloors,variant]=specs[kind],floors=baseFloors+level-1,W=4.55,D=4.35,Z=-.72,front=Z+D/2;
 coreParcel(b,kind);b.box('#8c9982',.10,.169,Z-.08,W+.28,.027,D+.32);
 const a=architecture(b,{W,D,Z,floors,stone,glass,accent,variant,setback:variant===1&&floors>=6?2:1,lite:false,kind,seed:hash(p.x,p.z)});
 // At street level each address has a subtle identity. No arbitrary bright
 // wall stripes, repeated cartoon emblems or imported copyrighted assets.
 if(kind==='player'||kind==='home2'){
  b.box('#6b746d',0,1.58,front+.067,.48,.20,.075);paw(b,0,1.54,front+.12,'#d1c8b5',.27);
  b.box('#aaa99a',kind==='player'?-1.96:1.96,.24,front+.43,.34,.17,.42);
 }else if(kind==='vet'){
  b.box('#e0dfd3',0,1.78,front+.067,.82,.32,.10);b.box('#9f6860',0,1.78,front+.135,.10,.235,.042);b.box('#9f6860',0,1.78,front+.135,.235,.10,.042);
 }else if(kind==='shop'){
  b.box('#7b7566',0,1.75,front+.074,2.42,.32,.12);
  for(let i=0;i<3;i++)b.box('#c8c3ae',-.19+i*.18,1.75,front+.15,.10,.16,.033);
  // Continuous low canopy and steel end caps above glazed retail bays.
  b.box('#686e65',0,1.35,front+.28,3.95,.12,.61,-.05);b.box('#a5a28f',0,1.40,front+.37,3.98,.043,.52,-.05);
 }else if(kind==='hotel'){
  b.box('#5b625d',0,1.75,front+.074,1.65,.32,.11);paw(b,0,1.70,front+.141,'#c9c2b1',.42);
  for(const x of [-1.36,1.36]){b.box('#b1ad9b',x,.25,front+.31,.64,.16,.43);b.ellLow('#7b9075',x,.44,front+.31,.27,.23,.22)}
 }
 return {labelY:a.roofY+.43,blocked:[footprintRect(0,Z+.06,W+.20,D+.42)]};
}
function corePark(b,p){
 coreParcel(b,'park');b.box('#93a68a',0,.161,-.5,4.90,.045,5.55);path(b,0,.10,1.04,5.80,'#cec6b1',.20);path(b,0,-.52,4.76,1.04,'#cec6b1',.205);
 // A genuine small square, with a pond/fountain, benches and foliage. Only
 // solid objects are obstacles; the cross paths and lawn remain walkable.
 groundDisc(b,'#c6c1af',0,-.70,1.22,.24);b.cyl('#a1a89f',0,.30,-.70,1.09,.18,1.09);b.cyl('#789ea5',0,.408,-.70,.88,.035,.88);b.cyl('#bdc7c0',0,.67,-.70,.09,.49,.09);b.ellLow('#b5cdcb',0,.92,-.70,.16,.13,.16);
 for(const [x,z,s] of [[-1.98,-2.54,.88],[1.93,-2.52,.82],[-1.93,1.25,.72],[1.98,1.28,.72]])tree(b,x,z,s,(Math.round(x+3)*2+Math.round(z+4))%4);
 bench(b,-1.65,-.64,Math.PI/2);bench(b,1.65,-.64,-Math.PI/2);bench(b,-1.30,1.88,0);lamp(b,2.02,2.34);lamp(b,-2.02,2.34);
 for(const x of [-1.82,1.83])flowerbed(b,x,-1.72,.83,.53);
 return {labelY:2.42,blocked:[footprintRect(0,-.70,2.30,2.30),footprintRect(-1.65,-.64,.52,1.55),footprintRect(1.65,-.64,.52,1.55)]};
}
function entrancePath(b,p,q,angle,town){const door=siteDoor(p,town);if(!door||!Number.isFinite(door.x)||!Number.isFinite(door.z))return;const dx=door.x-q.x,dz=door.z-q.z,local={x:dx*Math.cos(angle)-dz*Math.sin(angle),z:dx*Math.sin(angle)+dz*Math.cos(angle)},a={x:0,z:3.35},vx=local.x-a.x,vz=local.z-a.z,d=Math.hypot(vx,vz);if(d<=1.25)return;const length=d-1.20;b.box('#bdbbb1',a.x+vx/d*length/2,.176,a.z+vz/d*length/2,1.12,.024,length,0,Math.atan2(vx,vz),0)}
function worldBlocked(rect,x,z,angle){const corners=[[rect.minX,rect.minZ],[rect.minX,rect.maxZ],[rect.maxX,rect.minZ],[rect.maxX,rect.maxZ]].map(([a,b])=>[x+a*Math.cos(angle)+b*Math.sin(angle),z-a*Math.sin(angle)+b*Math.cos(angle)]);return {minX:Math.min(...corners.map(p=>p[0])),maxX:Math.max(...corners.map(p=>p[0])),minZ:Math.min(...corners.map(p=>p[1])),maxZ:Math.max(...corners.map(p=>p[1]))}}


function citySurround(b,radius){
 const halfX=(radius+1)*TOWN_SPACING,halfZ=(radius+.5)*TOWN_SPACING;
 // Continuous land, including the former inaccessible rectangle. No asphalt
 // is baked into this ground; edited/sold road segments are represented only
 // by the current authoritative road graph below.
 b.box('#8da77b',0,-.06,0,halfX*2+6,.12,halfZ*2+6);
 return new T.Box3(new T.Vector3(-halfX,0,-halfZ),new T.Vector3(halfX,9,halfZ));
}
function urbanParcel(b,x,z,lite){
 b.box('#92958b',x,.038,z,10.05,.13,10.05);b.box('#c8c4b8',x,.104,z,9.86,.055,9.86);b.box('#91a77e',x,.128,z,8.60,.044,8.60);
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
// Merge the original small procedural vehicle/signal parts into a single
// vertex-coloured mesh. Dynamic lamp ranges can change color without creating
// materials or draw calls every tick.
function trafficMerge(parts){
 const p=[],n=[],cl=[],idx=[],ranges=[];
 for(const m of parts){
  const g=m.geometry,pa=g.attributes.position,na=g.attributes.normal,ca=g.attributes.color,start=p.length/3;
  for(let i=0;i<pa.count;i++){p.push(pa.getX(i),pa.getY(i),pa.getZ(i));n.push(na.getX(i),na.getY(i),na.getZ(i));cl.push(ca.getX(i),ca.getY(i),ca.getZ(i))}
  if(g.index)for(let i=0;i<g.index.count;i++)idx.push(start+g.index.getX(i));else for(let i=0;i<pa.count;i++)idx.push(start+i);
  ranges.push([start,pa.count]);g.dispose();
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('normal',new T.Float32BufferAttribute(n,3));g.setAttribute('color',new T.Float32BufferAttribute(cl,3));g.setIndex(idx);g.computeBoundingBox();g.computeBoundingSphere();
 const mesh=new T.Mesh(g,material);mesh.receiveShadow=true;return {mesh,ranges};
}
function paintRange(mesh,range,color){
 const a=mesh.geometry.attributes.color,c=new T.Color(color);
 for(let i=range[0];i<range[0]+range[1];i++)a.setXYZ(i,c.r,c.g,c.b);
 a.needsUpdate=true;
}
// A softly faceted, tapered body and cabin: a real hood, raked windshields,
// roof and separate trunk, rather than two stacked toy boxes.
function vehicleHull(stations,color){
 const p=[],idx=[],cl=[],base=new T.Color(color);
 for(const [z,w,y0,y1] of stations){
  const h=y1-y0,ring=[[-w*.76,y0],[-w,y0+h*.23],[-w*.97,y1-h*.17],[-w*.76,y1],[w*.76,y1],[w*.97,y1-h*.17],[w,y0+h*.23],[w*.76,y0]];
  for(let i=0;i<ring.length;i++){p.push(ring[i][0],ring[i][1],z);const c=base.clone().multiplyScalar(i===3||i===4?1.07:i===0||i===7?.71:.96);cl.push(c.r,c.g,c.b)}
 }
 for(let k=1;k<stations.length;k++)for(let i=0;i<8;i++){const a=(k-1)*8+i,b=(k-1)*8+(i+1)%8,c=k*8+i,d=k*8+(i+1)%8;idx.push(a,c,b,b,c,d)}
 for(let i=1;i<7;i++)idx.push(0,i,i+1,(stations.length-1)*8,(stations.length-1)*8+i+1,(stations.length-1)*8+i);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(cl,3));g.setIndex(idx);g.computeVertexNormals();return new T.Mesh(g,material);
}
function makeTrafficVehicle(color,style=0){
 const b=batch(),brake=batch(),wagon=style%3===1,roof=wagon?.83:.78;
 const body=vehicleHull([[-.78,.31,.19,.45],[-.66,.38,.17,.49],[-.34,.39,.17,.52],[.24,.39,.17,.51],[.62,.37,.18,.44],[.78,.30,.21,.39]],color);
 const cabin=vehicleHull([[-.43,.29,.48,.55],[-.25,.31,.49,roof],[.12,.31,.49,roof],[.38,.29,.48,.55]],'#334b58');
 b.box(color,0,roof+.004,-.07,.53,.034,wagon?.53:.43);
 for(const side of [-1,1]){
  // Door pillars, window line and low mirror housings.
  b.box(color,side*.302,.64,-.10,.026,.26,.035);b.box('#263d48',side*.365,.555,.27,.065,.065,.085);
  b.box('#252e34',side*.377,.36,-.07,.025,.030,.10);
  for(const z of [-.47,.47]){
   b.cyl('#263036',side*.355,.22,z,.145,.083,.145,0,0,Math.PI/2);
   b.cyl('#a3aeb1',side*.399,.22,z,.079,.013,.079,0,0,Math.PI/2);
   b.cyl('#59676d',side*.407,.22,z,.035,.006,.035,0,0,Math.PI/2);
  }
  b.box('#fff4cd',side*.232,.345,.773,.175,.077,.026);
  b.box('#512e2c',side*.238,.352,-.777,.175,.082,.025);
  brake.box('#a4413a',side*.238,.354,-.792,.151,.062,.008);
 }
 b.box('#242f36',0,.28,.781,.25,.068,.023);b.box('#d1d6d6',0,.205,.756,.43,.040,.045);
 b.box('#d8d9d3',0,.226,-.783,.20,.071,.020);
 const {mesh,ranges}=trafficMerge([body,cabin,b.mesh(),brake.mesh()]);
 mesh.userData.brakeRange=ranges[3];mesh.userData.braking=false;mesh.userData.vehicleWidth=.82;mesh.userData.vehicleLength=1.59;return mesh;
}
function signalApproaches(signal,roads){
 const found=new Map(),center={x:signal.x,z:signal.z};
 for(const road of roads){
  if(project(center,road).d>.012)continue;
  for(const p of [road.a,road.b]){
   const dx=center.x-p.x,dz=center.z-p.z,len=Math.hypot(dx,dz);if(len<.12)continue;
   const d={x:dx/len,z:dz/len},axis=Math.abs(d.z)>=Math.abs(d.x)?'ns':'ew',key=axis+':'+(axis==='ns'?Math.sign(d.z):Math.sign(d.x));
   if(!found.has(key))found.set(key,{...d,axis,key,halfWidth:road.halfWidth??1.125});
  }
 }
 return [...found.values()];
}
function makeSignalHead(signal,approach){
 const b=batch(),red=batch(),green=batch();
 // Front faces traffic entering the junction; the pole sits outside the
 // carriageway on the approach side, with a hooded two-aspect head.
 b.cyl('#687578',0,.47,0,.040,.92,.040);b.cyl('#58666a',0,.055,0,.085,.09,.085);
 b.box('#273337',0,.91,0,.20,.39,.17);b.box('#3c4949',0,1.125,.026,.23,.055,.25);
 b.ell('#452d2e',0,.995,.091,.068,.068,.027);
 b.ell('#27483c',0,.825,.091,.068,.068,.027);
 red.ell('#ed4b42',0,.995,.118,.056,.056,.020);
 green.ell('#27483c',0,.825,.118,.056,.056,.020);
 const {mesh,ranges}=trafficMerge([b.mesh(),red.mesh(),green.mesh()]);
 const side=approach.halfWidth+.25,setback=1.40;
 mesh.position.set(signal.x-approach.x*setback+approach.z*side,.14,signal.z-approach.z*setback-approach.x*side);
 mesh.rotation.y=Math.atan2(-approach.x,-approach.z);
 mesh.name='traffic-signal-'+signal.id+'-'+approach.axis+'-'+(approach.axis==='ns'?Math.sign(approach.z):Math.sign(approach.x));
 Object.assign(mesh.userData,{signalId:signal.id,axis:approach.axis,approach:{x:approach.x,z:approach.z},redRange:ranges[1],greenRange:ranges[2]});
 return mesh;
}
function updateSignalHead(mesh,signal){
 const green=signal.phase===mesh.userData.axis;
 if(mesh.userData.phase===signal.phase&&mesh.userData.green===green)return;
 const redColor=green?'#452d2e':'#ed4b42',greenColor=green?'#31d17a':'#27483c';
 paintRange(mesh,mesh.userData.redRange,redColor);paintRange(mesh,mesh.userData.greenRange,greenColor);
 Object.assign(mesh.userData,{phase:signal.phase,green,red:!green,lampColor:green?greenColor:redColor});
}
export function addStreetLife(group,town,runtime=null,visuals=new Map(),blocked=[]){
 const land=landStream(group,town);
 const moving=[];
 const traffic=runtime||createResidentTraffic(town);
 if(runtime)syncResidentTraffic(traffic,town);
 const cars=new Map(),all=sites(town),lots=new Map(all.map(p=>[p.id,p]));
 const customRoads=custom(town),roadSegments=baseStreets(town).map(r=>({...r,halfWidth:Number.isFinite(r.width)?r.width/2:1.125})).concat(customRoads.map(r=>({...r,halfWidth:1.125})));
 const parkingObstacles=blocked.concat((town.zones||[]).map(p=>footprintRect(p.x,p.z,5.6,5.6)));
 function parkingReservations(except){
  const occupied=[];
  for(const [id,v] of visuals)if(id!==except)for(const p of [v.parking,v.endParking,v.startParking])if(p)occupied.push(p);
  return occupied;
 }
 // A scene rebuild may place a new street/building where a former bay was.
 // Preserve the rendered coordinate, but release the invalid reservation;
 // the car will move back toward its authoritative lane without teleporting.
 for(const [id,v] of visuals)for(const k of ['parking','endParking','startParking']){
  const p=v[k];if(p&&!isParkingPoseValid(p,{segments:roadSegments,blocked:parkingObstacles,occupied:parkingReservations(id)}))v[k]=null;
 }
 function parkingSlot(prepared,state){
  const goal=lots.get(state.goalId),preferred=goal?position(goal):null;
  const occupied=parkingReservations(state.id);
  return findParkingPose(prepared,{segments:roadSegments,blocked:parkingObstacles,occupied,preferred,allowOtherSide:false,slot:hash(goal?.x||0,goal?.z||0)});
 }
 function initialParking(state){
  const hit=nearest(state.at,roadSegments);if(!hit||hit.d>.001)return null;
  const far=roadDistance(hit.a,state.at)>roadDistance(hit.b,state.at)?hit.a:hit.b;
  const path=prepareTrafficPath([far,state.at]);return path?parkingSlot(path,state):null;
 }
 let snapshots=residentTrafficSnapshot(traffic),byHome=new Map(),lastTime=null;
 function vehicle(color,style=0){const car=makeTrafficVehicle(color,style);group.add(car);return car}
 const signalHeads=new Map();
 function renderSignals(focus={x:0,z:0}){
  const active=new Set(),signals=residentTrafficSignals(traffic);
  // Keep small lamps readable near the camera without adding hundreds of
  // tiny distant signal draw calls as the city expands.
  const visible=new Set(signals.map(s=>({id:s.id,d:Math.hypot(focus.x-s.x,focus.z-s.z)})).filter(s=>s.d<78).sort((a,b)=>a.d-b.d).slice(0,12).map(s=>s.id));
  for(const signal of signals){
   active.add(signal.id);let heads=signalHeads.get(signal.id);
   if(!heads){heads=signalApproaches(signal,roadSegments).map(a=>{const m=makeSignalHead(signal,a);group.add(m);return m});signalHeads.set(signal.id,heads)}
   for(const head of heads){updateSignalHead(head,signal);head.visible=visible.has(signal.id)}
  }
  for(const [id,heads] of signalHeads)if(!active.has(id)){for(const head of heads){group.remove(head);head.geometry.dispose()}signalHeads.delete(id)}
 }
 function renderTraffic(dt){
  byHome=new Map(snapshots.map(state=>[state.homeId,state]));
  const active=new Set();
  for(const state of snapshots){
   if(!state.at)continue;
   const id=state.id;active.add(id);let record=cars.get(id);
   if(!record){
    const home=lots.get(state.homeId),style=hash(home?.x||0,home?.z||0),color=['#a2383e','#c8993d','#64889c','#dedbd1','#4f6266','#8b9299'][style%6];
    const car=vehicle(color,style);car.name='resident-car-'+id;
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
   // A queued car belongs to the actual inbound lane, not a reserved
   // parking manoeuvre or an imaginary third bay. At red lights, queues and
   // intersections use the exact simulated path progress as well.
   const waiting=!!state.waitingReason,pose=state.parked&&v.parking?v.parking:record.prepared?(state.parked?trafficParkedPose(record.prepared,{end:'destination',terminalTurn:true,turnProgress}):trafficVisualPose(record.prepared,state.progress||0,{homeParking:v.startParking,destinationParking:waiting?null:v.endParking,terminalTurn:!waiting})):null;
   const target=state.phase==='stranded'&&!v.new?v:pose&&Number.isFinite(pose.x)&&Number.isFinite(pose.z)&&Number.isFinite(pose.angle)?pose:{x:base.x+Math.cos(base.angle)*.55,z:base.z-Math.sin(base.angle)*.55,angle:base.angle};
   if(v.new){v.x=target.x;v.z=target.z;v.angle=target.angle;v.new=false}
   else if(dt>0){
    const dx=target.x-v.x,dz=target.z-v.z,d=Math.hypot(dx,dz),step=Math.min(d,dt*Math.max(5,(state.speed||0)+1.4));
    const turn=Math.atan2(Math.sin(target.angle-v.angle),Math.cos(target.angle-v.angle));
    const next={x:v.x+(d>1e-6?dx*step/d:0),z:v.z+(d>1e-6?dz*step/d:0),angle:v.angle+Math.max(-dt*3.8,Math.min(dt*3.8,turn))};
    // Logical longitudinal gaps are guaranteed by the simulator. This extra
    // swept-pose guard prevents visually easing one car into another during
    // turns/parking transitions. Do not move a stopped body through another.
    const collides=q=>[...visuals].some(([other,w])=>other!==id&&!w.new&&Number.isFinite(w.x)&&trafficFootprintsOverlap(q,w,{carWidth:.82,carLength:1.59,clearance:.015}));
    if(!collides(next)||collides(v)){v.x=next.x;v.z=next.z;v.angle=next.angle}

   }
   v.lastPhase=state.phase;
   // The model's wheel bottoms are local +.075m. Rest them on the actual
   // elevated custom road or the lower original street, not in midair.
   const surfaceKey=Math.floor(v.x*2)+','+Math.floor(v.z*2);
   if(v.surfaceKey!==surfaceKey||v.surfaceRoads!==customRoads){v.surfaceKey=surfaceKey;v.surfaceRoads=customRoads;v.surfaceY=(nearest({x:v.x,z:v.z},customRoads)?.d??Infinity)<=1.1?.113:-.043}
   const targetY=state.parked&&v.parking? .065:v.surfaceY;
   if(!Number.isFinite(v.y))v.y=targetY;else if(dt>0)v.y+=(targetY-v.y)*Math.min(1,dt*8);
   car.position.set(v.x,v.y,v.z);car.rotation.y=v.angle;car.visible=true;
   const braking=!!state.waitingReason||(!state.parked&&Number.isFinite(record.speed)&&state.speed<record.speed-.08);
   if(car.userData.braking!==braking){paintRange(car,car.userData.brakeRange,braking?'#ff4d42':'#a4413a');car.userData.braking=braking}
   record.speed=state.speed;
   Object.assign(car.userData,{cityAction:'city:lot:'+state.homeId,cityGoal:state.goal,residentId:id,travelPhase:state.phase,trafficPosition:{x:base.x,z:base.z},trafficSpeed:state.speed,trafficGoal:state.goalId,waitingReason:state.waitingReason||null,queued:!!state.queued,parkingState:state.waitingReason==='parking'?'queue':state.parked&&v.parking?'bay':'road'});
  }
  for(const [id,rec] of cars)if(!active.has(id)){group.remove(rec.car);rec.car.geometry.dispose();cars.delete(id)}
  for(const id of visuals.keys())if(!active.has(id))visuals.delete(id);
 }
 renderTraffic(0);renderSignals();
 function sidewalk(p){
  const door=siteDoor(p,town),home=position(p),hit=door&&nearest(door,roadSegments);
  if(!hit||hit.d>.03)return null;
  const dx=hit.b.x-hit.a.x,dz=hit.b.z-hit.a.z,len=Math.hypot(dx,dz);
  if(len<.2)return null;
  const tangent={x:dx/len,z:dz/len},side=Math.sign((home.x-door.x)*tangent.z-(home.z-door.z)*tangent.x)||1;
  const normal={x:tangent.z*side,z:-tangent.x*side},offset=(hit.halfWidth??1.125)+.39;
  const center={x:door.x+normal.x*offset,z:door.z+normal.z*offset};
  const safe=point=>{
   const road=nearest(point,roadSegments);
   return road&&road.d>=(road.halfWidth??1.125)+.20&&road.d<=(road.halfWidth??1.125)+.90&&
    !parkingObstacles.some(r=>point.x>=r.minX-.24&&point.x<=r.maxX+.24&&point.z>=r.minZ-.24&&point.z<=r.maxZ+.24);
  };
  for(const span of [1.8,1.35,.90,.60]){
   let valid=true;for(let k=0;k<=12;k++){const a=-span+2*span*k/12;if(!safe({x:center.x+tangent.x*a,z:center.z+tangent.z*a})){valid=false;break}}
   if(valid)return {center,tangent,span};
  }
  return null;
 }
 for(const p of all.filter(p=>p.resident).reverse().slice(0,20)){
  const route=sidewalk(p);if(!route)continue;
  const seed=hash(p.x,p.z),walker=new T.Group();walker.name='resident-walker-'+p.resident.id;group.add(walker);walker.userData.cityAction='city:lot:'+p.id;
  const b=batch(),coat=['#687d86','#b28b70','#677a66','#8b7186'][seed%4],skin=['#dab08b','#c78f6b','#ead2b2'][seed%3],hair=['#5d4940','#776851','#3d4548'][seed%3];
  b.ellLow(coat,0,.90,0,.19,.29,.12);b.cyl(skin,0,1.09,0,.07,.15,.07);b.ellLow(skin,0,1.23,0,.135,.16,.13);b.ellLow(hair,0,1.33,-.025,.144,.085,.13);
  for(const side of [-1,1]){b.ellLow(coat,side*.185,.88,0,.068,.22,.072);b.ellLow(skin,side*.185,.66,.006,.058,.075,.058)}
  if(seed%2)b.box('#8d735a',.20,.80,-.06,.12,.24,.18);
  const body=attach(walker,b,{action:'city:lot:'+p.id});const legs=[];
  for(const side of [-1,1]){
   const leg=new T.Group();leg.position.set(side*.084,.55,0);walker.add(leg);
   const g=batch();g.cyl('#394950',0,-.23,0,.065,.45,.065);g.box('#333a3a',0,-.47,.047,.128,.078,.22);attach(leg,g,{action:'city:lot:'+p.id});legs.push(leg);
  }
  const pet=batch(),petColor=p.resident.pet?.species==='dog'?'#a88b70':'#bca37e';
  pet.ellLow(petColor,0,.19,-.39,.12,.13,.21);pet.ellLow(petColor,0,.32,-.23,.12,.13,.12);
  for(const side of [-1,1])pet.cone(petColor,side*.074,.45,-.23,.046,.13,.046);
  for(const side of [-1,1])for(const z of [-.48,-.32])pet.box(petColor,side*.065,.08,z,.055,.13,.060);
  const companion=attach(walker,pet,{action:'city:lot:'+p.id});
  const {center,tangent,span}=route,period=span*4/.55;
  moving.push(time=>{
   const state=byHome.get(p.id),visible=!state||state.phase==='home'||!state.at;walker.visible=visible;if(!visible)return;
   const f=((time+seed%23)%period+period)%period/period,walk=f<.5?f*4-1:3-f*4,direction=f<.5?1:-1;
   walker.position.set(center.x+tangent.x*span*walk,.13,center.z+tangent.z*span*walk);
   const target=Math.atan2(tangent.x*direction,tangent.z*direction);
   if(!Number.isFinite(walker.userData.heading))walker.userData.heading=target;
   else{const turn=Math.atan2(Math.sin(target-walker.userData.heading),Math.cos(target-walker.userData.heading));walker.userData.heading+=Math.max(-.15,Math.min(.15,turn))}
   walker.rotation.y=walker.userData.heading;
   const gait=Math.sin(time*7.4+seed%5);legs[0].rotation.x=.27*gait;legs[1].rotation.x=-.27*gait;
   body.position.y=.015*Math.abs(gait);companion.position.y=.013*Math.abs(Math.sin(time*9+seed%7));
  });
 }
 let courier,journey,journeyPath;
 const advance=(time,focus={x:0,z:0})=>{
  const dt=lastTime===null?0:Math.min(.25,Math.max(0,time-lastTime));lastTime=time;
  land(focus);snapshots=stepResidentTraffic(traffic,dt);renderTraffic(dt);renderSignals(focus);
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
 advance.runtime=traffic;advance.status=homeId=>byHome.get(homeId)||null;advance.snapshot=()=>snapshots;advance.signals=()=>residentTrafficSignals(traffic);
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
// Street surfaces are drawn from active graph segments only. Keep the
// existing two asphalt elevations, which are also used by traffic wheel
// placement; a new visual palette does not silently move the road graph.
const ROAD_STYLE={asphalt:['#414647','#444849','#474b4b','#484c4c'],bed:'#3c4041',concrete:'#bdbbb1',curb:'#a6a69e',paint:'#e4e3d9',seam:'#a8a79e',parking:'#747b78'};
const asphaltTone=p=>ROAD_STYLE.asphalt[hash(Math.round(p.x*2),Math.round(p.z*2))%ROAD_STYLE.asphalt.length];
const roadSidewalk=.46;
function roadFrames(path){
 const directions=path.slice(1).map((p,i)=>{const d={x:p.x-path[i].x,z:p.z-path[i].z},len=Math.hypot(d.x,d.z);return {x:d.x/len,z:d.z/len,len}});
 return path.map((point,i)=>{
  const a=directions[Math.max(0,i-1)],b=directions[Math.min(directions.length-1,i)],first=!i,last=i===path.length-1;
  const n1={x:a.z,z:-a.x},n2={x:b.z,z:-b.x};
  if(first||last)return {point,offset:first?n2:n1};
  const sx=n1.x+n2.x,sz=n1.z+n2.z,l=Math.hypot(sx,sz);
  if(l<.001)return {point,offset:n2};
  const x=sx/l,z=sz/l,dot=x*n1.x+z*n1.z,scale=Math.min(1.5,1/Math.max(.16,dot));
  return {point,offset:{x:x*scale,z:z*scale}};
 });
}
function visualRoad(path,width,y,layer){
 const clean=path.filter((p,i)=>!i||Math.hypot(p.x-path[i-1].x,p.z-path[i-1].z)>.000001);
 if(clean.length<2)return [];
 const frame=roadFrames(clean),result=[];
 for(let i=1;i<frame.length;i++){
  const a=frame[i-1].point,b=frame[i].point,dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
  if(len<.001)continue;
  result.push({a,b,len,dx:dx/len,dz:dz/len,normal:{x:dz/len,z:-dx/len},startOffset:frame[i-1].offset,endOffset:frame[i].offset,width,y,layer,angle:Math.atan2(dx,dz)});
 }
 return result;
}
function streetPoint(s,d,offset=0){
 const u=Math.max(0,Math.min(1,d/s.len)),n=u<1e-8?s.startOffset:u>1-1e-8?s.endOffset:s.normal;
 return {x:s.a.x+s.dx*s.len*u+n.x*offset,z:s.a.z+s.dz*s.len*u+n.z*offset};
}
function roadStrip(b,s,from,to,left,right,y,color){
 if(to-from<1e-5||right-left<1e-5)return;
 b.quad(color,[streetPoint(s,from,right),streetPoint(s,from,left),streetPoint(s,to,right),streetPoint(s,to,left)],y);
}
function roadBox(b,s,from,to,left,right,y,h,color){
 if(to-from<1e-5||right-left<1e-5)return;
 const p=streetPoint(s,(from+to)/2,(left+right)/2);
 b.box(color,p.x,y,p.z,right-left,h,to-from,0,s.angle,0);
}
function nearbyJunctions(s,junctions){
 const minX=Math.min(s.a.x,s.b.x)-.001,maxX=Math.max(s.a.x,s.b.x)+.001,minZ=Math.min(s.a.z,s.b.z)-.001,maxZ=Math.max(s.a.z,s.b.z)+.001;
 const result=[];
 for(const p of junctions){
  if(p.x<minX||p.x>maxX||p.z<minZ||p.z>maxZ)continue;
  const hit=project(p,s);if(hit.d<.0003)result.push({point:p,d:hit.u*s.len});
 }
 return result;
}
function remainingRoad(len,junctions,clearance){
 const cuts=junctions.map(q=>[Math.max(0,q.d-clearance),Math.min(len,q.d+clearance)]).sort((a,b)=>a[0]-b[0]);
 const result=[];let at=0;
 for(const [a,b] of cuts){if(a>at+.001)result.push([at,a]);at=Math.max(at,b)}
 if(at<len-.001)result.push([at,len]);
 return result;
}
function roadSurface(b,s,junctions,urban){
 const half=s.width/2,customRoad=s.layer==='custom',sidewalkY=customRoad?.145:.135,curbY=customRoad?.205:.149;
 // No rounded endcaps: a demolished gap remains genuinely empty. Custom
 // bends use clamped shared miters; the original centreline is untouched.
 roadBox(b,s,0,s.len,-half,half,(s.y-.006)/2,s.y-.006,ROAD_STYLE.bed);
 const detail=urban(streetPoint(s,s.len/2)),tessellation=Math.max(detail?3.1:7,s.len/90);
 for(let a=0;a<s.len-1e-6;){const end=Math.min(s.len,a+tessellation);roadStrip(b,s,a,end,-half,half,s.y,asphaltTone);a=end;}
 const local=nearbyJunctions(s,junctions);
 for(const [a,z] of remainingRoad(s.len,local,2.03)){
  for(const side of [-1,1]){
   const inner=half,outer=half+roadSidewalk,l=side<0?-outer:inner,r=side<0?-inner:outer;
   // Sidewalk top and raised curb are side bands, not a giant contrasting
   // slab under the carriageway. At a real junction both bands stop cleanly.
   roadBox(b,s,a,z,l,r,(sidewalkY-.004)/2,sidewalkY-.004,ROAD_STYLE.concrete);
   roadStrip(b,s,a,z,l,r,sidewalkY,ROAD_STYLE.concrete);
   const cl=side<0?-inner-.071:inner,cr=side<0?-inner:inner+.071;
   roadBox(b,s,a,z,cl,cr,curbY-.040,.080,ROAD_STYLE.curb);
   if(detail)for(let d=a+2.4;d<z-.18;d+=2.4)roadStrip(b,s,d-.012,d+.012,l,r,sidewalkY+.003,ROAD_STYLE.seam);
  }
 }
 for(const [a,z] of remainingRoad(s.len,local,3.05)){
  const step=Math.max(2.45,s.len/140),paintY=s.y+.009;
  // Preserve a neutral unmarked meeting area around intersections.
  for(let d=a+.42;d+.42<=z-.08;d+=step)roadStrip(b,s,d-.37,d+.37,-.034,.034,paintY,ROAD_STYLE.paint);
  if(s.width>=2.8&&detail)for(const side of [-1,1]){
   const edge=side*(half-.12);roadStrip(b,s,a+.02,z-.02,edge-.017,edge+.017,paintY,'#ced0c9');
  }
 }
 return local;
}
function markCrossings(b,s,local,urban,seen){
 for(const {point,d} of local){
  if(!urban(point))continue;
  for(const sign of [-1,1]){
   const room=sign<0?d:s.len-d;if(room<2.95)continue;
   // One crossing per real incoming approach, never a fake painted
   // connection over a short missing road.
   const vx=s.dx*sign,vz=s.dz*sign,key=Math.round(point.x*1e4)+':'+Math.round(point.z*1e4)+':'+Math.round(vx*100)+':'+Math.round(vz*100);
   if(seen.has(key))continue;seen.add(key);
   const within=2.37,center=d+sign*within,a=center-.34,z=center+.34,half=s.width/2,paintY=s.y+.010;
   const stripes=Math.max(4,Math.floor((s.width-.22)/.34)),spacing=(s.width-.22)/stripes;
   for(let i=0;i<stripes;i++){const c=-half+.11+(i+.5)*spacing;roadStrip(b,s,a,z,c-.085,c+.085,paintY,ROAD_STYLE.paint)}
   const stop=d+sign*2.85;
   const left=sign<0?.10:-half+.10,right=sign<0?half-.10:-.10;
   roadStrip(b,s,stop-.028,stop+.028,left,right,paintY,ROAD_STYLE.paint);
  }
 }
}
function roadLamp(b,s,q,side){
 const y=.14,under={x:q.x-s.normal.x*side*.36,z:q.z-s.normal.z*side*.36};
 b.cyl('#8d928c',q.x,y+.055,q.z,.105,.11,.105);
 b.box('#626b69',q.x,y+1.16,q.z,.052,2.32,.052);
 b.box('#707976',(q.x+under.x)/2,y+2.27,(q.z+under.z)/2,.055,.055,.39,0,s.angle+Math.PI/2,0);
 b.box('#8e9690',under.x,y+2.24,under.z,.18,.085,.22,0,s.angle,0);
 b.box('#e4dfcf',under.x,y+2.19,under.z,.13,.035,.17,0,s.angle,0);
}
function streetTree(b,q,seed){
 b.box('#9a9b8d',q.x,.08,q.z,.84,.16,.84);
 b.box('#827864',q.x,.165,q.z,.69,.025,.69);
 b.cyl('#8d8070',q.x,.72,q.z,.072,1.13,.072);
 const colors=['#5d8055','#72935d','#819e68'];
 b.ellLow(colors[seed%3],q.x,1.43,q.z,.48,.59,.46);
 b.ellLow(colors[(seed+1)%3],q.x+.23,1.54,q.z-.11,.34,.43,.34);
 b.ellLow(colors[(seed+2)%3],q.x-.21,1.55,q.z+.13,.34,.44,.34);
}
function streetDetails(group,town,segments,roadSegments,blocked,junctions,urban){
 const b=batch(),all=sites(town).filter(p=>!['vacant','avenue'].includes(p.kind)),buildings=blocked.slice(),doors=[];
 for(const p of all){const q=position(p);if(p.door&&p.id?.startsWith('site-'))buildings.push(footprintRect(q.x,q.z,5.6,5.6));const door=siteDoor(p,town);if(door)doors.push(door)}
 for(const q of town.zones||[])if(!q.removed)buildings.push(footprintRect(q.x,q.z,5.6,5.6));
 const parks=[],parkingRoads=roadSegments.map(r=>({...r,halfWidth:r.width/2}));
 // A few deterministic parallel curb bays near real doors. Reuse the same
 // clearance solver as moving cars; pads are visual only, not new roads.
 const nearSites=all.map(p=>({p,q:position(p),door:siteDoor(p,town)})).filter(q=>q.door).sort((a,b)=>Math.hypot(a.q.x,a.q.z)-Math.hypot(b.q.x,b.q.z)).slice(0,24);
 for(const {q,door} of nearSites){
  const choices=[];
  for(const s of segments){const h=project(door,s);if(h.d>.001)continue;for(const a of [s.a,s.b]){const d=Math.hypot(a.x-door.x,a.z-door.z);if(d>2.1){const right={x:(door.z-a.z)/d,z:-(door.x-a.x)/d};choices.push({a,d,side:(q.x-door.x)*right.x+(q.z-door.z)*right.z})}}}
  choices.sort((a,b)=>b.side-a.side||b.d-a.d);
  let park=null;
  for(const c of choices.slice(0,4)){
   const route=prepareTrafficPath([c.a,door]);
   park=findParkingPose(route,{segments:parkingRoads,blocked:buildings,occupied:parks,preferred:q,allowOtherSide:false,slot:0,carWidth:1.02,carLength:1.92});if(park)break;
  }
  if(!park)continue;parks.push(park);
  b.box(ROAD_STYLE.parking,park.x,.119,park.z,1.02,.042,1.92,0,park.angle,0);
  // White end ticks and a curbside edge are enough to recognise a bay.
  const point=(x,z)=>({x:park.x+x*Math.cos(park.angle)+z*Math.sin(park.angle),z:park.z-x*Math.sin(park.angle)+z*Math.cos(park.angle)});
  for(const z of [-.90,.90]){const a=point(-.44,z-.022),c=point(.44,z-.022),d=point(-.44,z+.022),e=point(.44,z+.022);b.quad(ROAD_STYLE.paint,[a,c,d,e],.144);}
 }
 const obstacles=buildings.concat(parks.map(q=>footprintRect(q.x,q.z,2.15,2.15))),placed=[];let lamps=0,trees=0;
 function free(q,r){
  if(doors.some(p=>Math.hypot(q.x-p.x,q.z-p.z)<2.65+r))return false;
  if(obstacles.some(p=>q.x+r>p.minX&&q.x-r<p.maxX&&q.z+r>p.minZ&&q.z-r<p.maxZ))return false;
  if(placed.some(p=>Math.hypot(p.x-q.x,p.z-q.z)<p.r+r+.35))return false;
  for(const road of parkingRoads)if(project(q,road).d<road.halfWidth+r+.045)return false;
  return true;
 }
 for(const s of segments){
  if(lamps>=32&&trees>=18)break;
  const local=nearbyJunctions(s,junctions);
  for(const [a,z] of remainingRoad(s.len,local,2.65)){
   for(let d=a+1.7,step=Math.max(8.9,(z-a)/120);d<z-1.1;d+=step){
    const center=streetPoint(s,d);if(!urban(center))continue;
    const seed=hash(Math.round(center.x),Math.round(center.z)),side=seed%2?1:-1;
    for(const sign of [side,-side]){const q=streetPoint(s,d,sign*(s.width/2+.34));if(lamps<32&&free(q,.09)){roadLamp(b,s,q,sign);placed.push({...q,r:.09});lamps++;break}}
    if(trees<18&&seed%3!==0){const d2=Math.min(z-.65,d+2.2),q=streetPoint(s,d2,-side*(s.width/2+.88));if(d2>a+.6&&free(q,.49)){streetTree(b,q,seed);placed.push({...q,r:.49});trees++}}
   }
  }
 }
 const mesh=attach(group,b);if(mesh){mesh.name='town-street-props';mesh.userData.urbanFurniture=true;mesh.userData.streetDetails={parking:parks.length,lamps,trees,bays:parks.map(({x,z,angle,carWidth,carLength})=>({x,z,angle,width:carWidth,length:carLength})),furniture:placed.map(p=>({...p}))};}
 // Not in the walking/collision mesh list: decorative posts and bays never
 // create new uneditable navigation barriers.
}
function district(group,town,bounds,terrain,blocked){
 const {x,z}=extent(town),u=bounds.max.x,v=bounds.max.z;
 for(const side of [-1,1]){
  terrain.box('#8da77b',side*(x+u)/2,-.12,0,x-u,.22,2*z);
  terrain.box('#8da77b',0,-.12,side*(v+z)/2,2*u,.22,z-v);
 }
 bounds.max.x=x;bounds.min.x=-x;bounds.max.z=z;bounds.min.z=-z;
 const baseSegments=baseStreets(town).map(r=>({...r,a:{...r.a},b:{...r.b},width:r.a.z===0&&r.b.z===0?2.9:2.25,layer:'base'}));
 const customSegments=[],baseVisual=baseRuns(baseSegments).flatMap(r=>visualRoad([r.a,r.b],r.width,.0315,'base')),customVisual=[];
 for(const r of town.roads||[]){
  customVisual.push(...visualRoad(r.path,2.25,.1875,'custom'));
  for(let i=1;i<r.path.length;i++)customSegments.push({a:{...r.path[i-1]},b:{...r.path[i]},roadId:r.id,width:2.25,layer:'custom'});
 }
 // Only nearby developed land gets detailed crossing/sidewalk seams and
 // street furniture. A small spatial hash avoids testing every building
 // for every road tile when the user expands the city.
 const bins=new Map(),cell=p=>[Math.floor(p.x/12),Math.floor(p.z/12)];
 for(const q of sites(town).filter(p=>!['vacant','avenue'].includes(p.kind)).map(position)){const key=cell(q).join(':');if(!bins.has(key))bins.set(key,[]);bins.get(key).push(q)}
 const urban=p=>{if(Math.abs(p.x)<14&&Math.abs(p.z)<16)return true;const [x,z]=cell(p);for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)if((bins.get((x+dx)+':'+(z+dz))||[]).some(q=>Math.hypot(p.x-q.x,p.z-q.z)<11))return true;return false};
 const junctions=network(town).junctions,crossings=new Set(),base=batch(),b=batch();
 for(const s of baseVisual){const local=roadSurface(base,s,junctions,urban);markCrossings(base,s,local,urban,crossings)}
 for(const s of customVisual){const local=roadSurface(b,s,junctions,urban);markCrossings(b,s,local,urban,crossings)}
 const baseMesh=attach(group,base);if(baseMesh){baseMesh.name='town-base-roads';baseMesh.userData.roadLayer='base';baseMesh.userData.roadSegments=baseSegments}
 const customMesh=attach(group,b);if(customMesh){customMesh.name='town-custom-roads';customMesh.userData.roadLayer='custom';customMesh.userData.roadSegments=customSegments}
 streetDetails(group,town,baseVisual.concat(customVisual),baseSegments.concat(customSegments),blocked,junctions,urban);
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
   b.box('#8da77b',24,-.18,24,size,.26,size);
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
