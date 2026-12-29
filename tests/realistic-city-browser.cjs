// Mobile city visual/traffic/parking regression through the actual game entry point.
// node tests/realistic-city-browser.cjs [repo-directory]; REALISTIC_QA_MODE=baseline is a negative control.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const http=require('node:http');const {pathToFileURL}=require('node:url');
const repo=path.resolve(process.argv[2]||path.join(__dirname,'..')),dir=path.join(repo,'dist'),out=process.env.REALISTIC_ARTIFACTS||path.join(__dirname,'..','qa-artifacts');
const mode=process.env.REALISTIC_QA_MODE||'candidate',key='karamelecheka-v1',targetId='plot:-2:1',targetResident='resident:-2:1';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.webp':'image/webp'};
const server=http.createServer((req,res)=>{let u=new URL(req.url,'http://127.0.0.1'),f=path.resolve(dir,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(dir+'/')){res.writeHead(403);return res.end()}fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);res.end('Not Found');return}res.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');res.end(d)})});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let failed=0;
async function check(name,fn){try{const details=await fn();console.log(JSON.stringify({name,status:'PASS',...details}));return details}catch(e){failed++;console.log(JSON.stringify({name,status:'FAIL',message:e.message,stack:String(e.stack).split('\n').slice(0,5)}));return null}}
function d2(a,b){return Math.hypot(a.x-b.x,a.z-b.z)}
function saveFixture(town,now){const pet={id:'qa-pet-1',species:'cat',name:'QA',breed:'Домашняя',coat:'Карамельный',trait:'Ласковый',house:0,age:.6,xp:0,needs:{food:75,water:80,clean:72,mood:83,health:100},location:'home',missing:false,hotelUntil:0,outfit:'Без одежды',care:0};return {coins:5000,last:now,pets:[pet],active:pet.id,house:0,houses:[{name:'Тестовый дом',level:1,feeder:false,waterer:false,bed:false,toy:false,unlocked:true},{name:'Резервный дом',level:1,feeder:false,waterer:false,bed:false,toy:false,unlocked:false}],tasks:{day:new Date().toLocaleDateString('sv-SE'),counts:{},claimed:[]},lifetime:{care:0,earned:0,walk:0,blocks:0},inventory:['Без одежды'],record:0,block:null,town}}
async function injectWorld(page){await page.evaluate(async()=>{const actual=performance.getEntriesByType('resource').map(e=>e.name).find(u=>/\/world\.js\?v=\d+$/.test(u));if(!actual)throw Error('world module not loaded');const {World}=await import(actual);const original=World.prototype.updateCamera;World.prototype.updateCamera=function(...args){window.__trafficQAWorld=this;return original.apply(this,args)}});await page.waitForFunction(()=>window.__trafficQAWorld?.sceneReady,null,{timeout:20000})}
async function showRoad(page,x,z,zoom=.38){await page.evaluate(({x,z,zoom})=>{const w=window.__trafficQAWorld;w.followPet=false;w.focus.set(x,.9,z);w.setPinch(zoom);w.updateCamera(0)},{x,z,zoom});await delay(250)}
async function waitCars(page){await page.waitForFunction(()=>{const w=window.__trafficQAWorld;if(w?.view!=='city'||!w.townScene?.ready||!w.sceneReady)return false;let count=0;w.group.traverse(o=>{if(o.userData.residentId&&o.visible)count++});return count>0},null,{timeout:35000})}
async function cars(page){return page.evaluate(()=>{const w=window.__trafficQAWorld,rows=[];w.group.traverse(o=>{if(!o.userData.residentId)return;let p=o.getWorldPosition(new w.focus.constructor());rows.push({id:o.userData.residentId,name:o.name,uuid:o.uuid,visible:o.visible,x:p.x,y:p.y,z:p.z,angle:o.rotation.y,phase:o.userData.travelPhase,goal:o.userData.cityGoal,speed:o.userData.trafficSpeed??null,center:o.userData.trafficPosition??null})});return rows})}
async function car(page,id=targetResident){const r=(await cars(page)).find(x=>x.id===id);assert(r,`missing rendered car ${id}`);return r}
async function shot(page,name){if(!process.env.NO_REALISTIC_SHOTS)await page.screenshot({path:path.join(out,name+'.png'),timeout:45000})}

async function register(page,fixture){
 await page.addInitScript(({fixture,key})=>{let last=null,virtual=performance.now();const raf=requestAnimationFrame.bind(window);window.__trafficQASpeed=6;window.requestAnimationFrame=cb=>raf(raw=>{if(last!==null&&raw>last)virtual+=(raw-last)*window.__trafficQASpeed;last=raw;cb(virtual)});if(!sessionStorage.getItem('__realisticQASeeded')){localStorage.setItem(key,JSON.stringify(fixture));sessionStorage.setItem('__realisticQASeeded','1')}},{fixture,key});
}
async function capture(page){
 return page.evaluate(()=>{const w=window.__trafficQAWorld,scene=w.townScene,signals=[],meshes=[],colorCount=new Set(),canvas=document.querySelector('#world canvas'),ctx=canvas.getContext('2d');scene.group.traverse(o=>{if(o.isMesh){const g=o.geometry,colors=g.getAttribute('color');if(colors)for(let i=0;i<colors.count;i+=Math.max(1,Math.floor(colors.count/1000)))colorCount.add([colors.getX(i),colors.getY(i),colors.getZ(i)].map(x=>x.toFixed(2)).join(','));meshes.push({name:o.name,faces:(g.index?.count||g.attributes.position.count)/3,action:o.userData.cityAction||null})}});w.group.traverse(o=>{if(o.name?.startsWith('traffic-signal-'))signals.push({name:o.name,data:o.userData})});return {view:w.view,renderer:ctx?'software':'webgl',zoom:w.getZoomScale(),angle:w.targetAngle,faces:meshes.reduce((n,m)=>n+m.faces,0),meshCount:meshes.length,colorCount:colorCount.size,meshes:meshes.filter(m=>m.name),signals,pixel:ctx?[...ctx.getImageData(canvas.width>>1,canvas.height>>1,1,1).data]:null}})
}
async function trafficTime(page){return page.evaluate(()=>window.__trafficQAWorld.streetLife.runtime.time)}
async function waitTrafficDelta(page,start,dt){await page.waitForFunction(({start,dt})=>window.__trafficQAWorld?.streetLife?.runtime?.time>=start+dt,{start,dt},{timeout:35000})}
async function vetDwell(page,workers,roadSegments,nearest){
 const handle=await page.waitForFunction(ids=>{const w=window.__trafficQAWorld,states=w.streetLife.snapshot(),rows=[];for(const id of ids){const s=states.find(s=>s.id===id);if(!s?.at||s.phase!=='working'||s.dwell>15.1||s.dwell<5)return false;let o;w.group.traverse(m=>{if(m.userData.residentId===id)o=m});if(!o?.visible)return false;const v=w.residentVisuals?.get(id);rows.push({id,at:s.at,dwell:s.dwell,speed:s.speed,x:o.position.x,z:o.position.z,y:o.position.y,parking:v?.parking||null,parkingState:o.userData.parkingState??null,angle:o.rotation.y})}return rows},workers,{timeout:70000});
 const before=await handle.jsonValue();await shot(page,mode+'-vet-workers');const t=await trafficTime(page);await waitTrafficDelta(page,t,1.2);const after=await cars(page),distances=[];
 for(const a of before){const b=after.find(o=>o.id===a.id);assert(b?.visible&&b.phase==='working'&&b.speed===0,'car disappeared/departed during parked dwell');assert(d2(a,b)<.10,'not settled '+JSON.stringify({a,b}));if(a.parking||a.parkingState==='bay')assert(nearest(a,roadSegments).d>=1.4,'bay on road centerline');}
 for(let i=0;i<before.length;i++)for(let j=i+1;j<before.length;j++)distances.push({a:before[i].id,b:before[j].id,d:d2(before[i],before[j])});
 // A plausible partial fix renders all overflow cars but reuses the exact
 // same turn pose. Keep actual rendered body centers separated.
 assert(distances.every(d=>d.d>=.76),'simultaneously stopped cars overlap '+JSON.stringify({before,distances}));
 return {before,distances};
}
async function monitorIntersectionsAndVet(page,workers){
 // Read the exact module consumed by the current page. This is observation of
 // the production simulator and actual meshes; no positions or phases written.
 await page.evaluate(async ids=>{
   const actual=performance.getEntriesByType('resource').map(e=>e.name).find(u=>/\/resident-traffic\.js\?v=\d+$/.test(u));
   if(!actual)throw Error('resident-traffic module missing');const {residentTrafficSignals}=await import(actual);if(typeof residentTrafficSignals!=='function')throw Error('active signal simulator API missing');
   const w=window.__trafficQAWorld,Q=window.__realisticQA={started:w.streetLife.runtime.time,phases:{},signalWaiters:{},cleared:{},owners:{},conflicts:[],parkingQueue:[],vetServed:{},samples:0,crossingSamples:0,meshSignals:0,signalMismatch:[],signalVisuals:{},hiddenCars:[],overlap:[],done:false};
   const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
   const sample=()=>{
    if(Q.done)return;const states=w.streetLife.snapshot(),signals=residentTrafficSignals(w.streetLife.runtime),now=w.streetLife.runtime.time,meshes=new Map(),heads=[];
    w.group.traverse(o=>{if(o.userData.residentId)meshes.set(o.userData.residentId,o);if(o.name?.startsWith('traffic-signal-'))heads.push(o)});
    Q.samples++;Q.meshSignals=Math.max(Q.meshSignals,heads.length);Q.currentTime=now;
    for(const head of heads){const u=head.userData,signal=signals.find(s=>s.id===u.signalId);if(!signal)continue;
     const expected=signal.phase===u.axis;
     if((u.phase!==signal.phase||u.green!==expected)&&Q.signalMismatch.length<16)Q.signalMismatch.push({head:head.name,phase:u.phase,expectedPhase:signal.phase,green:u.green,expected,t:now});
     const colors=head.geometry?.getAttribute('color');const linear=h=>{const n=parseInt(h,16)/255;return n<=.04045?n/12.92:Math.pow((n+.055)/1.055,2.4)};
     const active=expected?'#31d17a':'#ed4b42',inactive=expected?'#452d2e':'#27483c',colorAt=(range,hex)=>{if(!colors||!Array.isArray(range)||range[1]<1)return false;const idx=range[0],rgb=[colors.getX(idx),colors.getY(idx),colors.getZ(idx)];return rgb.every((c,i)=>Math.abs(c-linear(hex.slice(1+i*2,3+i*2)))<.03)};
     if((u.lampColor!==active||!colorAt(expected?u.greenRange:u.redRange,active)||!colorAt(expected?u.redRange:u.greenRange,inactive))&&Q.signalMismatch.length<16)Q.signalMismatch.push({head:head.name,phase:signal.phase,expected,active,u,t:now});
     let hash=0;if(colors)for(let i=0;i<colors.array.length;i++)hash=(Math.imul(hash,31)+Math.round(colors.array[i]*10000))|0;
     const visuals=Q.signalVisuals[head.name]||={};visuals[signal.phase]={hash,color:u.lampColor??null,green:u.green,axis:u.axis};
    }
    for(const signal of signals){
     const phases=Q.phases[signal.id]||=([]);if(!phases.includes(signal.phase))phases.push(signal.phase);if(signal.ownerId){const owners=Q.owners[signal.id]||=[];if(!owners.includes(signal.ownerId))owners.push(signal.ownerId)}
     // Two centre lines crossing at right angles in the same compact
     // junction would be simultaneous conflicting occupancy.
     const crossing=states.filter(s=>s.at&&s.moving&&dist(s.at,signal)<1.25);Q.crossingSamples+=crossing.length;
     for(let i=0;i<crossing.length;i++)for(let j=i+1;j<crossing.length;j++){const a=crossing[i],b=crossing[j];if(Math.abs(Math.cos(wrap(a.at.angle-b.at.angle)))<.65&&Q.conflicts.length<16)Q.conflicts.push({id:signal.id,a:a.id,b:b.id,at:[a.at,b.at],phase:signal.phase,owner:signal.ownerId,t:now})}
    }
    for(const s of states){
     const m=meshes.get(s.id);if(s.at&&(!m||!m.visible)&&Q.hiddenCars.length<16)Q.hiddenCars.push({id:s.id,phase:s.phase,t:now});
     if((s.waitingReason==='signal'||s.waitingReason==='junction')&&s.speed<.15){const prev=Q.signalWaiters[s.id];if(!prev)Q.signalWaiters[s.id]={signalId:s.signalId,reason:s.waitingReason,at:s.at,t:now,speed:s.speed}}
     else if(Q.signalWaiters[s.id]&&s.moving&&s.speed>.4&&dist(s.at,Q.signalWaiters[s.id].at)>.2){Q.cleared[s.id]={at:s.at,t:now,speed:s.speed};}
     if(ids.includes(s.id)&&s.goalId==='plot:0:1'){
       if(s.phase==='working'&&m?.visible&&s.speed===0){Q.vetServed[s.id]={at:s.at,visual:{x:m.position.x,z:m.position.z},t:now,parkingState:m.userData.parkingState}}
       if(s.waitingReason==='parking'&&m?.visible&&s.speed<.15&&Q.parkingQueue.length<12){const row={id:s.id,at:s.at,visual:{x:m.position.x,z:m.position.z},t:now,parkingState:m.userData.parkingState};if(!Q.parkingQueue.some(q=>q.id===s.id))Q.parkingQueue.push(row)}
     }
    }
    const parked=states.filter(s=>ids.includes(s.id)&&s.goalId==='plot:0:1'&&(s.phase==='working'||s.waitingReason)&&s.speed<.15);
    for(let i=0;i<parked.length;i++)for(let j=i+1;j<parked.length;j++){const a=parked[i],b=parked[j],ma=meshes.get(a.id),mb=meshes.get(b.id);if(!ma||!mb)continue;const d=dist(ma.position,mb.position);if(d<.70&&Q.overlap.length<16)Q.overlap.push({a:a.id,b:b.id,d,at:[a.at,b.at],visual:[ma.position.toArray(),mb.position.toArray()],t:now})}
    requestAnimationFrame(sample)
   };requestAnimationFrame(sample);
 },workers);
 let handle;try{handle=await page.waitForFunction(ids=>{const q=window.__realisticQA;if(!q)return false;const phaseCoverage=Object.values(q.phases).some(p=>['ns','ew','all-red'].every(v=>p.includes(v)));const passed=phaseCoverage&&Object.keys(q.cleared).length>0&&q.parkingQueue.length>0&&ids.every(id=>q.vetServed[id])&&q.currentTime-q.started>35;
 // Stop early for a confirmed conflict as this is a negative signal.
 return passed||q.conflicts.length>0||q.overlap.length>0||q.currentTime-q.started>125?q:false},workers,{timeout:150000})}catch(e){console.log(JSON.stringify({diagnostic:'runtime-monitor-timeout',message:e.message,data:await page.evaluate(()=>window.__realisticQA)}));throw e}
 const data=await handle.jsonValue();await page.evaluate(()=>window.__realisticQA.done=true);
 console.log(JSON.stringify({diagnostic:'runtime-monitor',data}));
 assert.deepEqual(data.conflicts,[],'simultaneous conflicting junction occupancy');
 assert.deepEqual(data.overlap,[],'vet waiting or stopped cars overlap rendered bodies');
 assert.deepEqual(data.hiddenCars,[],'runtime cars disappear from scene');
 assert(data.meshSignals>=2,'no visible signal heads');assert(data.crossingSamples>0,'no actual car passage observed');
 assert.deepEqual(data.signalMismatch,[],'signal head disagrees with controller phase');
 assert(Object.values(data.signalVisuals).some(v=>v.ns&&v.ew&&v.ns.hash!==v.ew.hash),'rendered signal vertex colors do not toggle with actual phase');
 assert(Object.values(data.phases).some(p=>['ns','ew','all-red'].every(v=>p.includes(v))),'no complete real signal cycle observed');
 assert(Object.keys(data.signalWaiters).length>0&&Object.keys(data.cleared).length>0,'no actual stop then resume under traffic control');
 assert(data.parkingQueue.length>0,'no actual vet overflow queue observed');
 assert(workers.every(id=>data.vetServed[id]),'not all three vet workers eventually arrived');
 await showRoad(page,0,4,.28);await shot(page,mode+'-signals-runtime');return data;
}

async function lightState(page){return page.evaluate(()=>{const w=window.__trafficQAWorld,l=w.sunLight,a=w.ambientLight,f=w.fillLight;return {view:w.view,time:w.cityTime,evening:w.scene.userData.urbanEvening,urban:w.scene.userData.urbanLighting,ambient:a.intensity,sun:l.intensity,sunColor:l.color.getHex(),fill:f.intensity,fog:w.scene.fog?.color.getHex()||null}})}
async function cleanMapAndLighting(page,render,home){
 await page.locator('#cityLabels').tap();
 await page.waitForFunction(()=>window.__trafficQAWorld?.cityLabels===false&&!document.querySelector('.marker[data-ready="true"]'),null,{timeout:10000});
 assert.equal(await page.locator('#cityLabels').getAttribute('aria-pressed'),'false');
 await showRoad(page,0,0,.85);await shot(page,mode+'-'+render+'-clean-overview');
 await showRoad(page,0,4,.28);await shot(page,mode+'-'+render+'-clean-day');const day=await lightState(page);
 await page.locator('[data-action="cityLight"]').tap();await page.waitForFunction(()=>window.__trafficQAWorld?.cityTime==='evening',null,{timeout:10000});await page.waitForTimeout(450);const dusk=await lightState(page);
 assert.equal(dusk.evening,true);assert.notEqual(dusk.sunColor,day.sunColor);assert.notEqual(dusk.fog,day.fog);await shot(page,mode+'-'+render+'-clean-sunset');
 await page.locator('[data-action="cityLight"]').tap();await page.waitForFunction(()=>window.__trafficQAWorld?.cityTime==='day',null,{timeout:10000});assert.deepEqual(await lightState(page),day);
 // Labels are deliberately off: choose a visible actual facet of the home,
 // not any DOM label or fake hit zone, then dispatch a real touch sequence.
 await page.evaluate(()=>{const w=window.__trafficQAWorld,l=w.townScene.landmarks.find(l=>l.action==='home');w.followPet=false;w.focus.set(l.position[0],1.1,l.position[2]);w.setPinch(.35);w.updateCamera(0)});await page.waitForTimeout(600);
 const target=await page.evaluate(()=>{const w=window.__trafficQAWorld,l=w.townScene.landmarks.find(l=>l.action==='home'),c=w.projectPoint(...l.position),action='city:lot:'+l.plotId;for(let dy=-40;dy<=160;dy+=6)for(let dx=-65;dx<=65;dx+=6){const x=Math.round(c.x+dx),y=Math.round(c.y+dy);if(![-4,0,4].every(dx=>[-4,0,4].every(dy=>document.elementFromPoint(x+dx,y+dy)?.tagName==='CANVAS')))continue;if(w.getHit({clientX:x,clientY:y})===action&&[-3,3].every(dx=>w.getHit({clientX:x+dx,clientY:y})===action))return {x,y,action}}return null});
 assert(target,'no body of home visible/tappable with labels off');const client=await page.context().newCDPSession(page);
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:target.x,y:target.y,id:1,radiusX:2,radiusY:2,force:1}]});await page.waitForTimeout(90);await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await client.detach();await page.waitForFunction(()=>window.__trafficQAWorld?.view==='home'&&window.__trafficQAWorld?.sceneReady,null,{timeout:12000});
 assert.deepEqual(await lightState(page),home,'city lighting leaked into pet home');
 await page.locator('.nav [data-go="city"]').tap();await waitCars(page);await page.locator('#cityLabels').tap();await page.waitForFunction(()=>window.__trafficQAWorld?.cityLabels&&document.querySelector('.marker[data-ready="true"]'),null,{timeout:10000});
 return {day,dusk,home,target,labelsRestored:true};
}

(async()=>{
 fs.mkdirSync(out,{recursive:true});const {createTown}=await import(pathToFileURL(path.join(dir,'town.js'))),{employment}=await import(pathToFileURL(path.join(dir,'planning.js'))),{baseStreets,nearest}=await import(pathToFileURL(path.join(dir,'streets.js')));const town=createTown(),jobs=employment(town).jobs,vet=town.plots.find(p=>p.kind==='vet'),workers=town.plots.filter(p=>jobs.get(p.id)?.destination.id===vet.id).map(p=>p.resident.id);assert(workers.length===3,'expected three vet workers');
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/`;const opts=process.env.QA_CHROMIUM_EXECUTABLE?{executablePath:process.env.QA_CHROMIUM_EXECUTABLE}:{channel:'chrome'};
 for(const render of process.env.REALISTIC_RENDER?[process.env.REALISTIC_RENDER]:['webgl','software']){
   const args=render==='software'?['--disable-webgl','--disable-dev-shm-usage']:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'];const browser=await chromium.launch({...opts,args});
   try{
    const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());const page=await ctx.newPage(),errors=[],httpErrors=[],shaderErrors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/shader|webglprogram|THREE\.WebGL/i.test(m.text())&&!(render==='software'&&/WebGL context could not be created|Error creating WebGL context/i.test(m.text())))shaderErrors.push(m.text())});page.on('response',r=>{if(r.status()>=400)httpErrors.push([r.status(),r.url()])});
    await register(page,saveFixture(town,Date.now()));await page.goto(url);await page.locator('#world canvas').waitFor({timeout:20000});await injectWorld(page);const home=mode==='baseline'?null:await lightState(page);await page.locator('.nav [data-go="city"]').tap();await waitCars(page);await page.waitForTimeout(500);
    await check(render+' mobile overview',async()=>{const info=await capture(page);assert.equal(info.renderer,render);assert(info.faces>1000&&info.colorCount>20&&info.meshCount>5);if(render==='software')assert(info.pixel[3]===255&&info.pixel.slice(0,3).some(c=>c>15),'black software canvas');await shot(page,mode+'-'+render+'-overview');console.log(JSON.stringify({diagnostic:'scene',render,info}));return {faces:info.faces,meshCount:info.meshCount,colorCount:info.colorCount,signals:info.signals.length}});
    await check(render+' close street',async()=>{await showRoad(page,0,4,.28);const info=await capture(page);assert(info.zoom<.5);await shot(page,mode+'-'+render+'-street');return {zoom:info.zoom,signals:info.signals.length}});
    if(render==='webgl'){
      if(mode==='baseline'){await check('working vet workers remain visible, stopped and separated',()=>vetDwell(page,workers,baseStreets(town),nearest));await check('rendered road signals exist and have phase states',async()=>{const info=await capture(page);assert(info.signals.length>=2,'no active road signals rendered');return {signals:info.signals.slice(0,10)}})}else await check('real signal cycles and exclusive traffic, vet queues and arrival',()=>monitorIntersectionsAndVet(page,workers));
    }
    if(mode!=='baseline')await check(render+' clean map labels and daylight/sunset with direct facade navigation',()=>cleanMapAndLighting(page,render,home));
    await check(render+' no JS/HTTP errors',async()=>{assert.deepEqual(errors,[]);assert.deepEqual(httpErrors,[]);assert.deepEqual(shaderErrors,[]);return {errors,httpErrors,shaderErrors}});await ctx.close();
   }finally{await browser.close()}
 }
 console.log(JSON.stringify({failed,mode,version:fs.readFileSync(path.join(repo,'VERSION'),'utf8').trim()}));process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=2}).finally(()=>server.close());
