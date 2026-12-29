import * as T from './vendor/three.module.js';
// Original procedural material detail (no external textures or asset copies).
// World-space variation stays anchored when a camera pans/zooms; subtle grain
// enriches asphalt, plaster, concrete and grass without adding triangles.
export function prepareUrbanMaterials(group){
 const originals=new Map(),owned=new Set();
 group.traverse(o=>{
  const source=o.material;if(!o.isMesh||!source?.isMeshStandardMaterial||!source.vertexColors||source.transparent)return;
  let material=originals.get(source);
  if(!material){
   material=source.clone();material.userData={...material.userData,urbanOwned:true};
   material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vUrbanWorld;\n'+shader.vertexShader.replace('#include <project_vertex>','vUrbanWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>');
    shader.fragmentShader=`varying vec3 vUrbanWorld;
float urbanHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float urbanNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(urbanHash(i),urbanHash(i+vec2(1.,0.)),f.x),mix(urbanHash(i+vec2(0.,1.)),urbanHash(i+vec2(1.,1.)),f.x),f.y);}
`+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec2 urbanUV=vUrbanWorld.xz+vUrbanWorld.y*vec2(.73,.41);
float urbanVegetation=smoothstep(.04,.20,diffuseColor.g-max(diffuseColor.r,diffuseColor.b));
float urbanLight=max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b);
float urbanGrain=urbanNoise(urbanUV*18.0)-.5;
float urbanMottling=urbanNoise(urbanUV*1.7)-.5;
float urbanGrass=urbanNoise(urbanUV*.28)-.5;
float urbanVariation=urbanGrain*mix(.055,.105,urbanVegetation)+urbanMottling*mix(.045,.15,urbanVegetation)+urbanGrass*.13*urbanVegetation;
// Preserve legibility of light lane paint, and natural muted vegetation.
urbanVariation*=1.0-.65*smoothstep(.7,.95,urbanLight);
float urbanLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(urbanLuma),.09*urbanVegetation)*clamp(1.0+urbanVariation,.82,1.12);`);
   };
   material.customProgramCacheKey=()=> 'urban-procedural-grain-v1';
   originals.set(source,material);owned.add(material);
  }
  o.material=material;
 });
 return owned;
}

// A small fountain is part of the actual editable park mesh, so moving the
// address moves the water with it. All effects are original geometry and use
// a fixed tiny budget; no simulated water physics or external textures.
export function addCityFountain(park){
 if(!park)return null;
 const group=new T.Group();group.name='urban-fountain-motion';group.position.set(0,0,-.70);park.add(group);
 const rippleGeometry=new T.RingGeometry(.94,1,28),dropGeometry=new T.SphereGeometry(.018,6,4),owned=new Set(),rings=[],drops=[];
 for(let i=0;i<3;i++){const material=new T.MeshBasicMaterial({color:'#e4f4f4',transparent:true,opacity:.22,depthWrite:false,side:T.DoubleSide});owned.add(material);const m=new T.Mesh(rippleGeometry,material);m.rotation.x=-Math.PI/2;m.position.y=.433+i*.0006;m.castShadow=false;group.add(m);rings.push(m)}
 const dropletMaterial=new T.MeshBasicMaterial({color:'#cce8eb',transparent:true,opacity:.72,depthWrite:false});owned.add(dropletMaterial);
 for(let i=0;i<8;i++){const m=new T.Mesh(dropGeometry,dropletMaterial);group.add(m);drops.push(m)}
 return {materials:owned,update(time){
  for(let i=0;i<rings.length;i++){const u=(time*.53+i/rings.length)%1,r=.075+.34*u;rings[i].scale.setScalar(r);rings[i].material.opacity=.26*(1-u)}
  for(let i=0;i<drops.length;i++){const u=(time*.9+i/drops.length)%1,angle=i*Math.PI*2/drops.length,r=.045+.34*u;drops[i].position.set(Math.cos(angle)*r,.95-.52*u+.17*Math.sin(Math.PI*u),Math.sin(angle)*r)}
 }};
}
