import assert from 'node:assert/strict';
import {bindTouchControls} from '../dist/touch-controls.js';
import {planWalk} from '../dist/world.js';
import * as T from '../dist/vendor/three.module.js';

function harness({care=false,view='city'}={}){
 const events=new Map(),captured=new Set(),calls={tap:0,down:0,move:0,up:[],pan:[],rotate:[],zoom:[]};let scale=1;
 const canvas={addEventListener:(name,fn)=>events.set(name,fn),removeEventListener(name){events.delete(name)},setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>captured.delete(id)};
 const world={view,getZoomScale:()=>scale,setPinch:v=>{scale=v;calls.zoom.push(v)},panByPixels:(x,y)=>calls.pan.push([x,y]),rotateAngle:v=>calls.rotate.push(v),rotate:v=>calls.rotate.push(v)};
 const dispose=bindTouchControls({canvas,getWorld:()=>world,gestureActive:()=>care,careDown:()=>calls.down++,careMove:()=>calls.move++,careUp:(_,cancel)=>calls.up.push(cancel),onTap:()=>calls.tap++});
 const send=(type,id,x,y)=>events.get(type)?.({pointerId:id,clientX:x,clientY:y,pointerType:'touch',cancelable:true,preventDefault(){},target:{closest:()=>null}});
 return {calls,send,captured,dispose,get scale(){return scale}};
}
{
 const h=harness();h.send('pointerdown',1,20,20);h.send('pointerup',1,20,20);assert.equal(h.calls.tap,1);
 h.send('pointerdown',1,20,20);h.send('pointermove',1,40,30);h.send('pointerup',1,40,30);assert.equal(h.calls.tap,1);assert.deepEqual(h.calls.pan.at(-1),[20,10]);assert.equal(h.captured.size,0);
 h.send('pointerdown',10,40,40);h.send('pointerdown',11,80,40);assert.equal(h.captured.size,2);h.send('pointermove',11,120,40);assert.equal(h.scale,.5);h.send('pointerup',11,120,40);h.send('pointermove',10,50,45);assert.deepEqual(h.calls.pan.at(-1),[10,5]);h.send('pointerup',10,50,45);assert.equal(h.calls.tap,1);
 h.send('pointerdown',2,40,80);h.send('pointerdown',3,80,80);h.send('pointermove',3,120,80);assert.equal(h.scale,.25,'second pinch retains earlier zoom');h.send('pointermove',3,120,100);assert(h.calls.rotate.some(v=>Math.abs(v)>.1),'twist rotates');h.send('pointercancel',3,120,100);h.send('pointerup',2,40,80);assert.equal(h.calls.tap,1);h.dispose();assert.equal(h.captured.size,0);
}
{
 const h=harness({care:true});h.send('pointerdown',1,20,20);h.send('pointerdown',2,25,25);h.send('pointermove',2,50,50);h.send('pointermove',1,30,30);h.send('pointerup',2,50,50);assert.equal(h.calls.up.length,0);h.send('pointercancel',1,30,30);assert.equal(h.calls.down,1);assert.equal(h.calls.move,1);assert.deepEqual(h.calls.up,[true]);assert.equal(h.calls.tap,0);assert.equal(h.captured.size,0);
}
{
 const bounds=new T.Box3(new T.Vector3(-12,0,-12),new T.Vector3(12,0,12));const start=new T.Vector3(-7,.15,0),end=new T.Vector3(7,.15,0);const blocked=[{minX:-2,maxX:2,minZ:-3,maxZ:3}];
 const path=planWalk(start,end,bounds,blocked);assert(path?.length>=2,'detour around house footprint');assert(path.at(-1).equals(end));let a=start;for(const b of path){for(let i=0;i<=100;i++){const t=i/100,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t;assert(!(x>-2&&x<2&&z>-3&&z<3),'walk must not clip through house')}a=b}
 assert.equal(planWalk(start,new T.Vector3(0,.15,0),bounds,blocked),null);assert.equal(planWalk(start,new T.Vector3(30,.15,0),bounds,blocked),null);assert.deepEqual(planWalk(start,new T.Vector3(-6,.15,2),bounds,blocked).length,1);
}
{const {buildParkScene}=await import('../dist/town-world.js');const park=buildParkScene({});const start=new T.Vector3(0,.15,.4);assert(planWalk(start,new T.Vector3(0,.15,6.65),park.walkBounds,park.blocked)?.length,'visible entry pathway must be walkable');assert.equal(planWalk(start,new T.Vector3(5.1,.15,-2.8),park.walkBounds,park.blocked),null,'pond cannot be a walk destination');}
console.log('Controls: taps, pointer capture/cancel, cumulative pinch, pan/twist and collision-safe path tests passed');
