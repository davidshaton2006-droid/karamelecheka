import assert from 'node:assert/strict';
import {createStroke,sampleStroke,resetStrokePointer,nextBathMode} from '../dist/care.js';
const apply=(s,x,y,t)=>sampleStroke(s,{x,y,t});
let s=createStroke('pet');apply(s,0,0,0);assert.equal(apply(s,0,0,100).value,0);
assert.equal(apply(s,.8,0,101).value,0);resetStrokePointer(s);
let now=0;
for(let i=0;i<20;i++){resetStrokePointer(s);apply(s,-.4,0,now);now+=100;apply(s,-.1,0,now);now+=100;apply(s,.2,0,now);now+=100}
assert.equal(apply(s,.2,0,now+100).value,100);
for(const mode of ['wet','wash','rinse']){
 s=createStroke(mode);now=0;
 for(let repeat=0;repeat<12;repeat++){resetStrokePointer(s);apply(s,-.5,-.3,now);now+=100;apply(s,-.5,.1,now);now+=100}
 assert.ok(apply(s,-.5,.1,now).value<34,'one zone cannot finish the bath');
 for(const x of [0,.5])for(let repeat=0;repeat<12;repeat++){resetStrokePointer(s);apply(s,x,-.3,now);now+=100;apply(s,x,.1,now);now+=100}
 assert.equal(apply(s,.5,.1,now).value,100);
}
s=createStroke('rinse');apply(s,0,.4,0);assert.equal(apply(s,0,0,100).accepted,false);
assert.equal(nextBathMode('wet'),'wash');assert.equal(nextBathMode('wash'),'rinse');assert.equal(nextBathMode('rinse'),null);
console.log('Care: direction, speed, 3-zone coverage, bath stages OK');
