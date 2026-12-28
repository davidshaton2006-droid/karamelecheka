import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {makePetRig,initialPose,registerPetReaction,updatePetPose,deformPet,updateCareCoverage} from '../dist/pet-animation.js';
for(const [file,kind] of [['kitten','cat'],['puppy','dog']]){
 const buf=await fs.readFile(new URL('../dist/models/'+file+'.mesh',import.meta.url));
 const n=buf.readUInt32LE(4),p=new Float32Array(n*3),norm=new Float32Array(n*3);
 let offset=12;
 for(let i=0;i<p.length;i++,offset+=2)p[i]=buf.readInt16LE(offset)/8192;
 for(let i=0;i<norm.length;i++,offset++)norm[i]=buf.readInt8(offset)/127;
 const rig=makePetRig(p,kind);
 assert.ok(rig.affected>n*.35&&rig.affected<n*.9,'sparse weighted regions');
 assert.ok(rig.head.length>0&&rig.tail.length>0&&rig.legs.every(x=>x.length>0));
 const out=p.slice(),normal=norm.slice(),pose=initialPose();
 let reaction=registerPetReaction(null,'pet',100,1);
 for(let t=0;t<10;t++)updatePetPose(pose,{time:1+t*.033,now:100+t*33,dt:.033,mode:'pet',active:true,walking:false,kind,reaction});
 assert.ok(pose.pitch<-.08&&pose.blink>.3,'petting changes facial expression');
 deformPet(rig,p,norm,out,normal,pose,1,0,false);
 assert.ok(out.some((x,i)=>Math.abs(x-p[i])>.015),'visible movement');
 assert.ok(out.every(Number.isFinite)&&normal.every(Number.isFinite));
 // Idle pose must not rewrite foot vertices (they retain bind positions).
 for(const leg of rig.legs)for(let j=0;j<leg.length;j+=2){const i=leg[j];assert.equal(out[i],p[i]);assert.equal(out[i+1],p[i+1]);assert.equal(out[i+2],p[i+2]);}
 for(let t=0;t<15;t++)updatePetPose(pose,{time:2+t*.033,now:2000+t*33,dt:.033,mode:'',active:false,walking:true,kind,reaction});
 assert.ok(pose.gait>.9,'walking engages diagonal paw gait');
 deformPet(rig,p,norm,out,normal,pose,2,0,true);
 assert.ok(rig.legs.every(leg=>Array.from(leg).some((i,j)=>j%2===0&&Math.abs(out[i+2]-p[i+2])>.01)),'all four joint regions move');
 assert.ok(out.every(Number.isFinite)&&normal.every(Number.isFinite));
 // Stop gait and reset feet, without accumulating drift.
 deformPet(rig,p,norm,out,normal,initialPose(),3,0,false,true);
 for(const leg of rig.legs)for(let j=0;j<leg.length;j+=2){const i=leg[j];assert.equal(out[i],p[i]);assert.ok(Math.abs(out[i+1]-Math.max(0,p[i+1]))<1e-6);assert.equal(out[i+2],p[i+2]);}
 reaction=registerPetReaction(null,'wash',100,1);
 for(let t=0;t<10;t++)updatePetPose(pose,{time:4+t*.033,now:100+t*33,dt:.033,mode:'wash',active:true,walking:false,kind,reaction});
 assert.ok(pose.ears<-.1&&pose.blink>.3,'wash lowers ears and shields eyes');
 for(let t=0;t<40;t++)updatePetPose(pose,{time:5+t*.033,now:2500+t*33,dt:.033,mode:'wash',active:true,walking:false,kind,reaction});
 assert.ok(Math.abs(pose.ears)<.12,'expired reaction does not restart from active flag');
}
console.log('Pet rig: both models, finite poses, sparse joints, care reactions and gait OK');

const care={amount:0,amounts:[0,0,0],wet:0,lastPulse:-Infinity};
updateCareCoverage(care,'wet',0,{zone:0,coverage:1});
assert.equal(care.amount,0);assert.ok(care.wet>0);
updateCareCoverage(care,'wash',120,{zone:0,coverage:.8});
assert.deepEqual(care.amounts,[.8,0,0]);
updateCareCoverage(care,'wash',240,{zone:1,coverage:1});
updateCareCoverage(care,'rinse',360,{zone:1,coverage:.25});
assert.deepEqual(care.amounts,[.8,.75,0]);
updateCareCoverage(care,'rinse',480,{zone:1,coverage:1});
assert.deepEqual(care.amounts,[.8,0,0]);
console.log('Wet has no suds; soap and rinse affect only their coverage zone');
const left=registerPetReaction(null,'pet',100,.9,{local:[-.24,1,.42],region:'head',direction:{x:-.7,y:.2}});
const right=registerPetReaction(null,'pet',100,.9,{local:[.24,1,.42],region:'head',direction:{x:.7,y:.2}});
let lp=initialPose(),rp=initialPose();
for(let t=0;t<12;t++){const opt={time:t*.033,now:100+t*33,dt:.033,mode:'pet',active:true,walking:false,kind:'cat'};updatePetPose(lp,{...opt,reaction:left});updatePetPose(rp,{...opt,reaction:right});}
assert.ok(lp.yaw<rp.yaw-.10&&lp.lean<0&&rp.lean>0,'pet follows accepted stroke side');
assert.ok(lp.blink>.4&&rp.blink>.4);
console.log('Localized stroke direction changes head gaze/lean');

const bath={amount:0,amounts:[0,0,0],wet:0,lastPulse:-Infinity};
let at=0;
for(const mode of ['wet','wash','rinse']){
 for(let zone=0;zone<3;zone++)updateCareCoverage(bath,mode,at+=120,{zone,coverage:1});
 assert.equal(bath.wet,1);
 assert.equal(bath.amount,mode==='wash'?1:0);
}
updateCareCoverage(bath,'dry',at+=120,{zone:1,coverage:.6});
assert.deepEqual(bath.moisture,[1,.4,1]);
for(let zone=0;zone<3;zone++)updateCareCoverage(bath,'dry',at+=120,{zone,coverage:1});
assert.equal(bath.wet,0);
assert.equal(bath.amount,0);
for(const kind of ['cat','dog']){
 const dryPose=z=>{
  const reaction=registerPetReaction(null,'dry',100,1,{local:[.2,.7,z],direction:{x:1,y:0}});
  return updatePetPose(initialPose(),{time:1,now:130,dt:.05,kind,reaction});
 };
 assert.ok(dryPose(.5).blink>dryPose(0).blink);
 assert.ok(Math.abs(dryPose(-.5).tailYaw-dryPose(0).tailYaw)>.01);
}
