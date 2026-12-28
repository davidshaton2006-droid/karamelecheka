import assert from 'node:assert/strict';
import {createStroke,sampleStroke,resetStrokePointer,nextBathMode} from '../dist/care.js';
const apply=(s,x,y,t)=>sampleStroke(s,{x,y,t});
let s=createStroke('pet');apply(s,0,0,0);assert.equal(apply(s,0,0,100).value,0);
assert.equal(apply(s,.8,0,101).value,0);resetStrokePointer(s);
let now=0;
for(let i=0;i<20;i++){resetStrokePointer(s);apply(s,-.4,0,now);now+=100;apply(s,-.1,0,now);now+=100;apply(s,.2,0,now);now+=100}
assert.equal(apply(s,.2,0,now+100).value,100);
for(const mode of ['wet','wash','rinse','dry']){
 s=createStroke(mode);now=0;
 for(let repeat=0;repeat<12;repeat++){resetStrokePointer(s);apply(s,-.5,-.3,now);now+=100;apply(s,-.5,.1,now);now+=100}
 assert.ok(apply(s,-.5,.1,now).value<34,'one zone cannot finish the bath');
 for(const x of [0,.5])for(let repeat=0;repeat<12;repeat++){resetStrokePointer(s);apply(s,x,-.3,now);now+=100;apply(s,x,.1,now);now+=100}
 assert.equal(apply(s,.5,.1,now).value,100);
}
s=createStroke('rinse');apply(s,0,.4,0);assert.equal(apply(s,0,0,100).accepted,false);
assert.equal(nextBathMode('wet'),'wash');assert.equal(nextBathMode('wash'),'rinse');assert.equal(nextBathMode('rinse'),'dry');assert.equal(nextBathMode('dry'),null);
console.log('Care: direction, speed, 3-zone coverage, bath stages OK');
import {holdProgress,scoreThrow} from '../dist/care.js';
s=createStroke('wash');
assert.equal(sampleStroke(s,{x:0,y:0,t:0,contact:false,zone:1}).accepted,false);
assert.equal(sampleStroke(s,{x:.1,y:0,t:100,contact:true,zone:2}).accepted,false,'entry into hit area cannot earn movement');
const surface=sampleStroke(s,{x:.3,y:0,t:200,contact:true,zone:2});
assert.equal(surface.accepted,true);assert.equal(surface.zone,2);assert.equal(surface.direction.x,1);
assert.ok(s.zones[2]>0&&s.zones[0]===0&&s.zones[1]===0);
const beforeMiss=surface.value;
assert.equal(sampleStroke(s,{x:.4,y:0,t:300,contact:false,zone:2}).value,beforeMiss);
assert.equal(sampleStroke(s,{x:.6,y:0,t:400,contact:true,zone:2}).value,beforeMiss);
assert.equal(holdProgress(140,false,'feed'),0);assert.ok(holdProgress(140,true,'feed')>0);
assert.equal(scoreThrow({x:0,y:0,t:0},{x:3,y:4},100),null);
assert.ok(scoreThrow({x:0,y:0,t:0},{x:90,y:60},300).strength>0);
console.log('Surface care: contact-only stroke, gap reset, local zones, bowl and throw rules OK');
