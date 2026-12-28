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
  metal:'#506a61', copper:'#bd7956', foliage:['#568e67','#74a273','#82ad79','#9cbb83'],
  blossom:['#d88982','#edc58f','#f0dfb9','#dfafad'],
};
const PALETTES=[
  ['#d9b58e','#a9664c','#648779'], ['#b4c4a2','#6b8373','#b17e52'], ['#d8b3a7','#947365','#70898b'],
  ['#dfd0b0','#6e8892','#af7554'], ['#a7bdbe','#596b7c','#c39a62'], ['#d7c5a1','#8d785e','#59847b'],
];
const info={player:{label:'Мой дом',action:'home',style:0},home2:{label:'Дом 2',action:'home2',style:1},park:{label:'Парк',action:'park'},shop:{label:'Лавка заботы',action:'shop',style:2},vet:{label:'Ветклиника',action:'vet',style:3},hotel:{label:'Зоогостиница',action:'hotel',style:4}};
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
function pitchedRoof(b,c,x,z,y,w,d,rise,wall,lite=false){b.roofEnd(wall,x,y,z,w,rise,d);const W=w+.34,D=d+.36,R=rise+.15,L=Math.hypot(W*.5,R),a=Math.atan2(R,W*.5);b.box(c,x-W*.25,y+R*.5,z,L,.15,D,0,0,a);b.box(c,x+W*.25,y+R*.5,z,L,.15,D,0,0,-a);b.box('#d1ab83',x,y+R,z,.17,.13,D+.07);for(const side of [-1,1])b.box(C.trim,x+side*W*.5,y-.03,z,.14,.15,D);if(!lite)for(let k=1;k<=3;k++){const yy=y+R*k/4;for(const side of [-1,1])b.box(c,x+side*(W*.5*(1-k/4)),yy+.07,z,.065,.045,D,0,0,-side*a)}}
function paw(b,x,y,z,color,s=1){b.ell(color,x,y,z,s*.28,s*.20,.06);for(let i=0;i<4;i++)b.ell(color,x+(i-1.5)*s*.19,y+s*(i===0||i===3?.25:.32),z,s*.095,s*.12,.05)}
function home(b,terrain,p,seed){
  const type=p.kind,style=info[type]?.style??seed%PALETTES.length,[wall,roof,accent]=PALETTES[style];const commercial=['shop','vet','hotel'].includes(type),X=0,Z=-.62,W=commercial?5.9:5.45,D=commercial?4.75:4.35,H=(type==='hotel'?3.75:commercial?2.9:2.65)+(Math.min(3,Math.max(1,p.level||1))-1)*.26,front=Z+D/2;
  // A contact-toned footprint grounds each structure even on software 3D without shadow maps.
  terrain.box('#748f63',.25,.158,Z-.08,W+.55,.025,D+.45);path(terrain,0,front+(4.7-front)*.50,1.38,4.7-front,C.path,.17);
  b.box('#ac9b7d',X,.24,Z,W+.12,.16,D+.13);b.box(wall,X,.32+H/2,Z,W,H,D);b.box(C.trim,0,.39,Z,W+.11,.15,D+.08);
  for(let x of [-W/2+.08,W/2-.08])for(let z of [Z-D/2+.08,Z+D/2-.08])b.box(C.trim,x,.32+H/2,z,.15,H,.15);
  b.box(C.trim,0,H+.28,Z,W+.18,.16,D+.15);pitchedRoof(b,roof,X,Z,H+.33,W,D,commercial?1.05:1.25,wall);
  // Chimneys, gutters, framed multi-pane windows, two-tone siding and porch.
  const chimneyX=1.55,chimneyZ=Z-.82;b.box('#9d8070',chimneyX,H+1.12,chimneyZ,.48,1.58,.52);b.box('#b8a390',chimneyX,H+1.96,chimneyZ,.60,.12,.64);
  b.box('#cdbb9d',0,.22,front+.26,1.75,.14,.6);b.box('#e3d4b5',0,.30,front+.08,1.55,.14,.36);door(b,0,front+.03,1.16,.82,1.68,accent);
  for(let x of [-1.69,1.69]){facade(b,x,front+.03,1.56,1.05,1.03,0);b.box(accent,x-.76,1.56,front+.10,.23,1.16,.10);b.box(accent,x+.76,1.56,front+.10,.23,1.16,.10);b.box(C.woodLight,x,.92,front+.24,1.25,.20,.33);for(let i=0;i<4;i++)b.ell(C.blossom[(seed+i)%4],x+(i-1.5)*.24,1.08,front+.29,.12,.11,.12)}
  for(const side of [-1,1])for(const z of [Z-1.12,Z+1.04])facade(b,side*W/2,z,1.56,.92,.98,side*Math.PI/2);
  if(type==='hotel'||(p.level||1)>=2){for(let x of [-1.43,1.43])facade(b,x,front+.035,H-.49,.76,.73);for(const side of [-1,1])facade(b,side*W/2,Z,H-.49,.68,.68,side*Math.PI/2)}
  if(type==='shop'){
    b.box('#f4d3af',0,H-.16,front+.09,3.95,.55,.18);paw(b,-1.46,H-.17,front+.22,'#977454',.52);for(let i=0;i<9;i++)b.box(i%2?'#e7cfac':'#b56856',(i-4)*.51,2.43,front+.56,.51,.13,.98,-.23);for(let x of [-2.45,2.45])b.box(accent,x,1.27,front+.48,.10,2.25,.10);
  }else if(type==='vet'){
    b.box('#f3e9d6',0,H-.13,front+.08,1.32,.74,.17);b.box('#be6b6a',0,H-.13,front+.20,.18,.53,.075);b.box('#be6b6a',0,H-.13,front+.20,.53,.18,.08);
  }else if(type==='hotel'){
    b.box('#e1cfa6',0,H-.16,front+.09,2.22,.68,.18);paw(b,0,H-.22,front+.20,'#7b6658',.76);
  }else{
    b.box(C.woodLight,0,2.31,front+.35,1.87,.16,.89,-.08);b.box(roof,0,2.43,front+.35,1.93,.13,.90,-.08);for(let x of [-.82,.82])b.box(C.trim,x,1.24,front+.66,.105,2.1,.105);
    if(type==='player'){b.box('#c99c64',0,2.65,front+.06,.73,.43,.11);paw(b,0,2.59,front+.16,'#f6e2b7',.50);b.cyl(C.wood,3.45,.72,2.83,.055,1.34,.055);b.box('#b67650',3.68,1.28,2.83,.55,.35,.065);b.ell('#f1d3a0',3.65,1.26,2.89,.14,.12,.04)}
  }
  fence(b,0,0,8.05,8.05); // Low side fences, with the front approach left open.
  for(const x of [-3.05,3.05]){flowerbed(b,x,3.19,1.08,.59);shrubs(b,x,-3.04,.53)}
  tree(b,-3.4,-3.52,.92,seed%4);if(seed%3===0)pine(b,3.46,-3.42,.92);else tree(b,3.46,-3.42,.85,(seed+1)%4);
  if(p.resident?.pet){const cat=p.resident.pet.species==='cat',col=(seed%2?'#c99b72':'#e1c5a4');const x=2.62,z=3.38;b.ell(col,x,.45,z,.3,.3,.42);b.ell(col,x,.72,z+.22,.27,.28,.26);for(let side of [-1,1]){if(cat)b.cone(col,x+side*.16,.98,z+.22,.10,.25,.10);else b.ell('#ab845f',x+side*.22,.68,z+.17,.12,.22,.13);for(let dz of [-.20,.20])b.ell(col,x+side*.18,.25,z+dz,.10,.17,.12)}b.ell('#624b3d',x,.69,z+.48,.068,.047,.047)}
  return {labelY:H+1.65,footprint:[-W/2-.12,W/2+.12,Z-D/2-.12,front+.80]};
}
function homeLod(b,t,p,seed){
 const [wall,roof,accent]=PALETTES[seed%PALETTES.length],W=5.3,D=4.15,Z=-.62,H=2.7+(Math.min(3,Math.max(1,p.level||1))-1)*.26,front=Z+D/2;
 t.box('#748f63',.25,.158,Z-.08,W+.45,.025,D+.35);path(t,0,front+(4.7-front)*.5,1.38,4.7-front,C.path,.17);
 b.box('#ac9b7d',0,.24,Z,W+.12,.16,D+.13);b.box(wall,0,.32+H/2,Z,W,H,D);b.box(C.trim,0,H+.28,Z,W+.18,.16,D+.15);pitchedRoof(b,roof,0,Z,H+.33,W,D,1.11,wall,true);
 door(b,0,front+.03,1.16,.82,1.68,accent);for(let x of [-1.63,1.63]){b.box(C.trim,x,1.57,front+.035,1.08,1.02,.12);b.box(C.paneLight,x,1.57,front+.12,.89,.84,.06);b.box(C.trim,x,1.57,front+.17,.055,.84,.035)}b.box(C.trim,1.55,H+1.12,Z-.82,.48,1.42,.52);
 for(let side of [-1,1])b.box(C.trim,side*4.025,.45,0,.06,.095,8.05);
 b.cyl(C.wood,-3.42,.65,-3.5,.12,1.22,.12);b.cone(C.foliage[0],-3.42,1.55,-3.5,.67,1.75,.67);b.cone(C.foliage[2],-3.42,2.1,-3.5,.49,1.19,.49);
 if(p.resident?.pet){const c='#d0a476',cat=p.resident.pet.species==='cat';b.ellLow(c,2.68,.39,3.2,.25,.25,.33);b.ellLow(c,2.68,.65,3.4,.22,.23,.22);for(let side of [-1,1]){if(cat)b.cone(c,2.68+side*.13,.85,3.4,.08,.20,.08);else b.box('#a67e57',2.68+side*.21,.63,3.35,.13,.21,.12,0,0,side*.30)}}
 return {labelY:H+1.65,footprint:[-W/2-.12,W/2+.12,Z-D/2-.12,front+.5]};
}
function vacant(b,terrain,seed,lite=false){
  // Empty plot remains visibly green, with a planted perimeter and a small build sign.
  for(let x of [-3.42,3.42]){path(terrain,x,0,.18,6.9,'#a6b584',.16);if(!lite)for(let z of [-3.3,3.3])shrubs(b,x,z,.46)}
  path(terrain,0,-3.42,6.8,.18,'#a6b584',.16);path(terrain,0,3.42,6.8,.18,'#a6b584',.16);
  groundDisc(terrain,'#a4b682',0,0,1.10,.158);b.box(C.wood,0,.48,0,.085,.85,.085);b.box('#e0c799',0,.95,0,.91,.46,.11);b.box('#729169',0,.95,.07,.59,.075,.045);b.box('#729169',0,.95,.08,.075,.31,.045);
  if(!lite&&seed%2===0){tree(b,-3.52,-3.48,.82,seed%4)}else{pine(b,-3.45,-3.46,.83)}
}
function pond(b,terrain,x,z,r){groundDisc(terrain,'#a9aa90',x,z,r+.22,.16);b.cyl('#c4bba3',x,.23,z,r+.09,.16,r+.09);b.cyl('#588b95',x,.325,z,r-.12,.04,r-.12);b.cyl('#75adb0',x,.35,z,r*.72,.024,r*.72);b.cyl('#aacac2',x-.08*r,.365,z+.05*r,r*.39,.018,r*.50);for(let i=0;i<5;i++){const a=i*2.39;let xx=x+Math.cos(a)*r*.7,zz=z+Math.sin(a)*r*.64;b.ell('#719b76',xx,.39,zz,.17,.035,.14);if(i%2===0)b.ell('#e8a8a5',xx,.44,zz,.075,.06,.075)}}
function miniPark(b,t){
  path(t,0,0,1.1,8.5);path(t,0,0,8.5,1.1);groundDisc(t,C.path,0,0,1.8,.155);groundDisc(t,C.lawn,0,0,1.21,.185);
  pond(b,t,2.54,-2.44,.91);tree(b,-3.05,-3.05,1.13,1);tree(b,3.35,3.25,.93,3);pine(b,3.35,-3.50,.9);tree(b,-3.52,2.82,.93,2);
  bench(b,-2.24,1.27,-Math.PI/2);bench(b,2.28,1.49,Math.PI/2);flowerbed(b,-1.55,-3.35,1.3,.6);flowerbed(b,1.7,3.4,1.4,.7);lamp(b,-.85,-3.5);lamp(b,.85,3.5);
  for(let x of [-2.95,-1.47]){b.box('#b78c68',x,.65,-1.95,.11,.94,.11);b.box('#d9bd84',x,.98,-1.95,.16,.10,.45)}b.box('#8caa8c',-2.21,1.10,-1.95,1.65,.13,.17);
}
function cityTerrain(terrain,plots,radius){
 const S=TOWN_SPACING, span=(radius*2+1)*S, half=span/2;terrain.box(C.meadow,0,-.25,0,span+8,.36,span+8);terrain.box(C.asphalt,0,-.07,0,span,.14,span);
 for(const p of plots){const x=p.x*S,z=p.z*S;terrain.box(C.curb,x,.048,z,10.0,.15,10.0);terrain.box(C.paving,x,.112,z,9.84,.06,9.84);terrain.box(hash(p.x,p.z)%2?C.lawn:C.lawn2,x,.127,z,8.6,.045,8.6);
   // Fine curb paving seams, diagonal corner pavers and road paint are geometry, not decals.
   if(Math.max(Math.abs(p.x),Math.abs(p.z))<=2)for(let k=-3;k<=3;k++){terrain.box('#c7bfa8',x+k*1.22,.149,z-4.59,.032,.008,.62);terrain.box('#c7bfa8',x+k*1.22,.149,z+4.59,.032,.008,.62)}
   if(Math.max(Math.abs(p.x),Math.abs(p.z))<=2)for(const side of [-1,1]){terrain.box('#b4ae9c',x+side*4.99,.07,z,.06,.14,10);terrain.box('#b4ae9c',x,.07,z+side*4.99,10,.14,.06)}
 }
 for(let i=-radius;i<=radius+1;i++){let a=(i-.5)*S;for(let j=-radius;j<=radius;j++){let b=j*S;for(let k=-2;k<=2;k+=(Math.abs(i-.5)>2.5||Math.abs(j)>2?2:1)){terrain.box(C.roadPaint,a,.018,b+k*1.65,.065,.011,.70);terrain.box(C.roadPaint,b+k*1.65,.018,a,.70,.011,.065)}if(i<=radius&&i>-radius&&Math.abs(i-.5)<=2.5&&Math.abs(j)<=2){for(let k=-2;k<=2;k++){terrain.box('#dfd5be',a+k*.28,.026,b+4.56,.155,.014,1.09);terrain.box('#dfd5be',b+4.56,.026,a+k*.28,1.09,.014,.155)}}}}
 return new T.Box3(new T.Vector3(-half,0,-half),new T.Vector3(half,6.4,half));
}
function starterTown(){const reserved=new Map([['0:0','player'],['1:0','home2'],['0:-1','park'],['-1:0','shop'],['0:1','vet'],['1:-1','hotel']]);const occupied=new Set(['-2:-1','-2:1','-1:-2','1:2','2:-1','2:1']);const plots=[];for(let z=-2;z<=2;z++)for(let x=-2;x<=2;x++){const k=`${x}:${z}`,kind=reserved.get(k)||(occupied.has(k)?'residence':'vacant');plots.push({id:'plot:'+k,x,z,kind,level:kind==='vacant'?0:1})}return {radius:2,plots}}

export function buildTownScene(state){
 const town=state?.town?.plots?.length?state.town:starterTown(),plots=town.plots,radius=Number.isInteger(town.radius)?town.radius:2,group=new T.Group();group.name='Карамельный город';const bounds=new T.Box3(),walkable=[],blocked=[],landmarks=[],terrain=batch();bounds.copy(cityTerrain(terrain,plots,radius));
 // Each lot is one static vertex-coloured draw call and one click target; all
 // road/path/lawn geometry is one shared scene draw, lowering WebGL overhead.
 for(const p of plots){const x=p.x*TOWN_SPACING,z=p.z*TOWN_SPACING,seed=hash(p.x,p.z),b=batch(),t=offsetBatch(terrain,x,z),service=info[p.kind],lite=Math.max(Math.abs(p.x),Math.abs(p.z))>2;const action=service?.action??`city:lot:${p.id}`;let y=1.25,label=service?.label??(p.kind==='vacant'?'Участок':p.resident?.name||'Дом жителя');
   if(p.kind==='park'){miniPark(b,t);y=2.2}
   else if(p.kind==='vacant'){vacant(b,t,seed,lite);y=1.30}
   else {const h=lite&&!service?homeLod(b,t,p,seed):home(b,t,p,seed);y=h.labelY;const [a,c,d,e]=h.footprint;blocked.push({minX:x+a,maxX:x+c,minZ:z+d,maxZ:z+e})}
   const m=attach(group,b,{x,z,action});if(m)m.name=`town-lot-${p.id}`;
   const lm={label,position:[x,y,z],action,plotId:p.id};landmarks.push(lm);
 }
 const terrainMesh=attach(group,terrain);terrainMesh.name='town-roads-and-lawns';walkable.push(terrainMesh);
 const span=(radius*2+1)*TOWN_SPACING;
 return {group,landmarks,bounds,walkBounds:bounds.clone(),walkY:.15,walkable,blocked,focus:[0,.9,0],distance:Math.max(33,span*.94),height:span*.77,spawn:[0,.15,4.55]};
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
