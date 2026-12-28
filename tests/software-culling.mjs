import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import * as T from '../dist/vendor/three.module.js';

// Exercise the exact shipped CanvasRenderer with real Three.js math and an
// in-memory canvas. Do not copy its rasterizer into the test.
const source=await readFile(new URL('../dist/world.js',import.meta.url),'utf8');
const rendererClass=source.match(/^class CanvasRenderer\b[\s\S]*?^}\s*$/m);
assert.ok(rendererClass,'software renderer class found');
const CanvasRenderer=new Function('T','document','sphereGeo','cylinderGeo','performance',
  rendererClass[0]+';return CanvasRenderer');
function setup(){
  let frame;
  const ctx={
    createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
    putImageData:image=>{frame=image;},
  };
  const doc={createElement:()=>({getContext:()=>ctx,style:{}})};
  const Renderer=CanvasRenderer(T,doc,{}, {},performance);
  const renderer=new Renderer();renderer.setSize(100,100);
  const scene=new T.Scene();scene.background=new T.Color('#000');
  const camera=new T.PerspectiveCamera(60,1,.1,10);camera.position.z=3;camera.lookAt(0,0,0);
  function draw(){
    renderer.lastDraw=-Infinity;
    assert.equal(renderer.render(scene,camera),true);
    return frame.data.slice();
  }
  function center(){
    const pixels=draw(),i=(Math.floor(frame.height/2)*frame.width+Math.floor(frame.width/2))*4;
    return [...pixels.slice(i,i+4)];
  }
  return {renderer,scene,camera,draw,center};
}
const trianglePositions=[-.75,-.75,0,.75,-.75,0,0,.75,0];
function triangle(){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(trianglePositions,3));
  return new T.Mesh(geometry,new T.MeshBasicMaterial({color:'#ff0000'}));
}
const foreground=pixel=>pixel[0]>100&&pixel[1]===0&&pixel[2]===0;
const black=pixel=>assert.deepEqual(pixel,[0,0,0,255]);

test('offscreen static mesh skips vertex iteration after warm cached bound',()=>{
  const {scene,center}=setup(),mesh=triangle();
  scene.add(mesh);mesh.position.x=1000;
  black(center()); // establishes its local bound
  const attr=mesh.geometry.attributes.position,original=attr.getX;
  let accesses=0;
  attr.getX=function(i){accesses++;return original.call(this,i);};
  black(center());
  assert.equal(accesses,0,'cached offscreen bound must avoid even reading mesh vertices');
  mesh.position.x=0;
  assert.ok(foreground(center()),'moving the same cached mesh into view must render it');
  assert.ok(accesses>0,'visible triangle gets rasterized');
});

test('static attribute identity and version invalidate bounds',()=>{
  const {scene,center}=setup(),mesh=triangle();
  scene.add(mesh);assert.ok(foreground(center()));
  const p=mesh.geometry.attributes.position;
  for(let i=0;i<p.count;i++)p.setX(i,p.getX(i)+1000);
  p.needsUpdate=true;
  black(center());
  const original=p.getX;
  let accesses=0;
  p.getX=function(i){accesses++;return original.call(this,i);};
  black(center());
  assert.equal(accesses,0,'updated offscreen static geometry is now cacheable');
  mesh.geometry.setAttribute('position',new T.Float32BufferAttribute(trianglePositions,3));
  assert.ok(foreground(center()),'replacing position attribute must invalidate the old offscreen sphere');
});

test('dynamic geometry and explicit opt-out cannot be culled using stale rest bounds',()=>{
  const {scene,center}=setup(),mesh=triangle();
  const p=mesh.geometry.attributes.position;
  p.setUsage(T.DynamicDrawUsage);
  for(let i=0;i<p.count;i++)p.setX(i,p.getX(i)+1000);
  scene.add(mesh);black(center());
  // This mutation intentionally does not signal a GPU update: the software
  // renderer reads CPU positions, and dynamic geometry must stay uncullable.
  for(let i=0;i<p.count;i++)p.setX(i,trianglePositions[i*3]);
  assert.ok(foreground(center()));
  mesh.geometry.setAttribute('position',new T.Float32BufferAttribute(trianglePositions,3));
  mesh.position.z=-20;mesh.scale.setScalar(10);
  black(center()); // wholly beyond camera far plane
  mesh.frustumCulled=false;
  assert.ok(foreground(center()),'an explicit culling opt-out must be respected');
});

test('hidden parents skip their child meshes',()=>{
  const {scene,center}=setup(),group=new T.Group();
  group.add(triangle());scene.add(group);group.visible=false;
  black(center());
  group.visible=true;
  assert.ok(foreground(center()));
});

test('conservative transformed bounds preserve pixels of sheared edge geometry',()=>{
  const {scene,draw}=setup(),parent=new T.Group(),mesh=triangle();
  parent.add(mesh);scene.add(parent);parent.scale.set(3,.3,1);mesh.rotation.z=.87;
  let visiblyDrawn=0;
  for(let i=0;i<24;i++){
    parent.position.set(-5+i*.44,.2,0);
    mesh.frustumCulled=false;
    const uncullable=draw();
    mesh.frustumCulled=true;
    const culled=draw();
    assert.deepEqual(culled,uncullable,'visible pixels may not disappear at sheared frustum edge, sample '+i);
    if(uncullable.some((v,j)=>j%4===0&&v>100))visiblyDrawn++;
  }
  assert.ok(visiblyDrawn>5,'test actually exercises several visible/partially visible samples');
});
