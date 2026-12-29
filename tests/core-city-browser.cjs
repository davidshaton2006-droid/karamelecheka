// Editable core regression at the real mobile game entry point.
// node tests/core-city-browser.cjs [repo-directory]; CITY_QA_MODE=baseline reproduces 0.6.1 deficits.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const http=require('node:http');const {pathToFileURL}=require('node:url');
const repo=path.resolve(process.argv[2]||path.join(__dirname,'..')),dir=path.join(repo,'dist'),out=process.env.CITY_ARTIFACTS||path.join(__dirname,'..','qa-city-artifacts');
const mode=process.env.CITY_QA_MODE||'interactive',key='karamelecheka-v1';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.webp':'image/webp'};
const server=http.createServer((req,res)=>{let u=new URL(req.url,'http://127.0.0.1'),f=path.resolve(dir,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(dir+'/')){res.writeHead(403);return res.end()}fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);res.end('Not Found');return}res.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');res.end(d)})});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let failed=0;
async function check(name,fn){try{const details=await fn();console.log(JSON.stringify({name,status:'PASS',...details}));return details}catch(e){failed++;console.log(JSON.stringify({name,status:'FAIL',message:e.message,stack:String(e.stack).split('\n').slice(0,5)}));return null}}
function d2(a,b){return Math.hypot(a.x-b.x,a.z-b.z)}
function saveFixture(town,now){const pet={id:'qa-pet-1',species:'cat',name:'QA',breed:'Домашняя',coat:'Карамельный',trait:'Ласковый',house:0,age:.6,xp:0,needs:{food:75,water:80,clean:72,mood:83,health:100},location:'home',missing:false,hotelUntil:0,outfit:'Без одежды',care:0};return {coins:5000,last:now,pets:[pet],active:pet.id,house:0,houses:[{name:'Тестовый дом',level:1,feeder:false,waterer:false,bed:false,toy:false,unlocked:true},{name:'Резервный дом',level:1,feeder:false,waterer:false,bed:false,toy:false,unlocked:false}],tasks:{day:new Date().toLocaleDateString('sv-SE'),counts:{},claimed:[]},lifetime:{care:0,earned:0,walk:0,blocks:0},inventory:['Без одежды'],record:0,block:null,town}}
async function injectWorld(page){await page.evaluate(async()=>{const actual=performance.getEntriesByType('resource').map(e=>e.name).find(u=>/\/world\.js\?v=\d+$/.test(u));if(!actual)throw Error('world module not loaded');const {World}=await import(actual);const original=World.prototype.updateCamera,hit=World.prototype.getHit;World.prototype.updateCamera=function(...args){window.__trafficQAWorld=this;return original.apply(this,args)};World.prototype.getHit=function(e){const result=hit.call(this,e);if(e.type)window.__cityQAHit={result,x:e.clientX,y:e.clientY,type:e.type};return result}});await page.waitForFunction(()=>window.__trafficQAWorld?.sceneReady,null,{timeout:20000})}

async function tap(page,action){await page.locator(`[data-action="${action}"]`).tap({timeout:8000})}
async function city(page){
 await page.locator('.nav [data-go="city"]').tap();
 await page.waitForFunction(()=>window.__trafficQAWorld?.view==='city'&&window.__trafficQAWorld?.townScene?.ready&&window.__trafficQAWorld?.sceneReady,null,{timeout:35000});
 await delay(350);
}
async function shot(page,name){if(!process.env.NO_CITY_SHOTS)await page.screenshot({path:path.join(out,mode+'-'+name+'.png'),timeout:20000})}
async function state(page){return page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)}
async function frame(page,p,zoom=.4){await page.evaluate(({p,zoom})=>{const w=window.__trafficQAWorld;w.followPet=false;w.focus.set(p.x,1.1,p.z);w.setPinch(zoom);w.updateCamera(0)},{p,zoom});await delay(600)}
async function scene(page){
 return page.evaluate(()=>{const w=window.__trafficQAWorld,meshes=[],landmarks=w.townScene.landmarks,core=w.townScene.coreLandmarks||[];w.group.updateMatrixWorld(true);
 w.townScene.group.traverse(o=>{if(!o.isMesh)return;const g=o.geometry;g.computeBoundingBox();const b=g.boundingBox.clone().applyMatrix4(o.matrixWorld);const c=g.getAttribute('color');let colors=new Set();if(c)for(let i=0;i<c.count;i+=Math.max(1,Math.floor(c.count/1000)))colors.add([c.getX(i),c.getY(i),c.getZ(i)].map(x=>x.toFixed(2)).join(','));
 meshes.push({name:o.name,uuid:o.uuid,action:o.userData.cityAction||null,core:!!o.userData.coreCity,triangles:(g.index?.count||g.attributes.position.count)/3,colors:colors.size,bounds:{min:b.min.toArray(),max:b.max.toArray()}})});
 return {landmarks,core,meshes,view:w.view,renderer:document.querySelector('#world').dataset.renderMode||'webgl',world:{focus:w.focus.toArray(),zoom:w.getZoomScale(),angle:w.targetAngle}}});
}
const originalActions=['home','home2','park','shop','vet','hotel'];
async function touchSeq(client,frames){
 for(let i=0;i<frames.length;i++){const pts=frames[i];await client.send('Input.dispatchTouchEvent',{type:i===0?'touchStart':pts.length?'touchMove':'touchEnd',touchPoints:pts.map(([x,y,id])=>({x,y,id,radiusX:2,radiusY:2,force:1}))});await delay(90)}
}
async function gesture(page){
 await frame(page,{x:0,z:0},.65);
 const client=await page.context().newCDPSession(page);
 const before=(await scene(page)).world;
 const coords=await page.evaluate(()=>{let r=document.querySelector('#world').getBoundingClientRect();const free=(x,y)=>document.elementFromPoint(x,y)?.tagName==='CANVAS';
 for(let y=r.top+155;y<r.bottom-90;y+=20)for(let x=r.left+45;x<r.right-170;x+=10)if([[x,y],[x+80,y],[x-20,y-16],[x+128,y+35]].every(p=>free(...p)))return [x,y];return null});
 assert(coords,'no free touch pair available');let [x,y]=coords;
 await touchSeq(client,[[[x,y,1],[x+80,y,2]],[[x-10,y-8,1],[x+105,y+18,2]],[[x-20,y-16,1],[x+128,y+35,2]],[]]);
 await delay(350);const after=(await scene(page)).world;await client.detach();
 assert(after.zoom<before.zoom*.8,'pinch did not zoom '+JSON.stringify({coords,before,after}));assert(Math.abs(after.angle-before.angle)>.07,'twist did not rotate');assert(Math.hypot(after.focus[0]-before.focus[0],after.focus[2]-before.focus[2])>.1,'pan did not move focus');
 assert.equal(await page.locator('#game').getAttribute('data-view'),'city');return {coords,before,after};
}
async function markerPoint(page,landmark){
 await frame(page,{x:landmark.position[0],z:landmark.position[2]},.35);
 return page.evaluate(l=>{const w=window.__trafficQAWorld,actions=[l.action,'city:lot:'+l.plotId],c=w.projectPoint(...l.position);const free=(x,y)=>document.elementFromPoint(x,y)?.tagName==='CANVAS';for(let dy=-40;dy<=160;dy+=6)for(let dx=-65;dx<=65;dx+=6){const x=Math.round(c.x+dx),y=Math.round(c.y+dy);if(![-4,0,4].every(dx=>[-4,0,4].every(dy=>free(x+dx,y+dy))))continue;let hit=w.getHit({clientX:x,clientY:y});if(actions.includes(hit)&&[-3,3].every(dx=>w.getHit({clientX:x+dx,clientY:y})===hit))return {x,y,hit}}return null},landmark)
}
async function projectedTap(page,point){
 const pos=await page.evaluate(p=>{const w=window.__trafficQAWorld,q=w.projectPoint(p.x,.14,p.z);return {x:q.x,y:q.y,tag:document.elementFromPoint(q.x,q.y)?.tagName}},point);
 assert.equal(pos.tag,'CANVAS','target obstructed by HUD');await page.touchscreen.tap(pos.x,pos.y);return pos;
}
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const {createTown}=await import(pathToFileURL(path.join(dir,'town.js'))),{baseStreets,network,frontage,position,sites}=await import(pathToFileURL(path.join(dir,'streets.js')));
 const town=createTown();town.gridRadius=2;
 // Simulate the pre-0.7 persistent plot format, without new world addresses.
 for(const p of town.plots){delete p.wx;delete p.wz;delete p.door;delete p.angle}delete town.baseRoadCuts;

 const fixture=saveFixture(town,Date.now());fixture.houses[1].unlocked=true;
 fixture.houses[0].level=3;fixture.houses[0].feeder=true;fixture.record=117;fixture.pets[0].xp=42;const pet2={...fixture.pets[0],id:'qa-pet-2',name:'QA2',house:1};fixture.pets.push(pet2);
 const version=fs.readFileSync(path.join(repo,'VERSION'),'utf8').trim();
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url=`http://127.0.0.1:${server.address().port}/`;const opts=process.env.QA_CHROMIUM_EXECUTABLE?{executablePath:process.env.QA_CHROMIUM_EXECUTABLE}:{channel:'chrome'};
 const browser=await chromium.launch({...opts,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
  await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  const page=await ctx.newPage(),errors=[],httpErrors=[],packs=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)httpErrors.push([r.status(),r.url()]);if(/district-\d+\.pack/.test(r.url()))packs.push(r.url())});
  await page.addInitScript(({fixture,key})=>{if(!sessionStorage.getItem('__cityQASeeded')){localStorage.setItem(key,JSON.stringify(fixture));sessionStorage.setItem('__cityQASeeded','1')}},{fixture,key});
  await page.goto(url);await page.locator('#world canvas').waitFor({timeout:20000});await injectWorld(page);await city(page);
  const before=await scene(page);await shot(page,'overview');
  console.log(JSON.stringify({version,mode,renderer:before.renderer,core:before.core,meshes:before.meshes.map(m=>({name:m.name,action:m.action,core:m.core,triangles:m.triangles,colors:m.colors,bounds:m.bounds})),packs}));
  await check('central model is not an imported monolith',async()=>{assert(!before.meshes.some(m=>m.core||m.name==='original-owner-city-core'),'imported static core is still active');assert.equal(packs.length,0,'old district packs were fetched');return {packs}});
  await check('six independently modeled original landmarks with facades',async()=>{const list=[];for(const action of originalActions){const l=before.landmarks.find(l=>l.action===action||l.action==='city:'+action);assert(l,'missing '+action);let m=before.meshes.filter(x=>x.action===l.action||l.plotId&&x.action==='city:lot:'+l.plotId);assert(m.length>0,'no separately editable mesh for '+action);assert(m.some(x=>x.triangles>20&&x.colors>1),'no detailed colored facade for '+action);if(action!=='park')assert(m.some(x=>x.bounds.max[1]-x.bounds.min[1]>2.7),'missing multistorey scale '+action);list.push({action,meshes:m.map(x=>x.name),height:m.map(x=>x.bounds.max[1]-x.bounds.min[1])})}return {list}});
  await check('mobile touch pan/pinch/twist preserves city',()=>gesture(page));await shot(page,'zoom-rotated');
  await check('six original destination markers open the correct scenes',async()=>{const visited=[];for(const action of originalActions){const l=before.landmarks.find(l=>l.action===action||l.action==='city:'+action);assert(l,'missing '+action);await frame(page,{x:l.position[0],z:l.position[2]},.55);const marker=page.locator(`.marker[data-action-label="${l.action}"][data-ready="true"]`);await marker.tap({timeout:8000});await page.waitForFunction(action=>window.__trafficQAWorld?.view===(action==='home2'?'home':action),action,{timeout:8000});visited.push(action);await city(page)}return {visited}});
  if(mode!=='baseline')await check('original six destinations independently clickable from 3D facade',async()=>{const hasCleanMap=await page.locator('#cityLabels').count()>0;if(hasCleanMap){await page.locator('#cityLabels').tap();await page.waitForFunction(()=>!document.querySelector('.marker[data-ready="true"]'),null,{timeout:15000})}let destinations=[];for(const action of originalActions){const l=before.landmarks.find(l=>l.action===action||l.action==='city:'+action);assert(l,'missing '+action);const p=await markerPoint(page,l);assert(p,'no visible mesh hit for '+action);await page.evaluate(()=>window.__cityQAHit=null);await page.touchscreen.tap(p.x,p.y); console.log(JSON.stringify({diagnostic:'facade-tap',action,p,view:await page.locator('#game').getAttribute('data-view'),actual:await page.evaluate(()=>window.__cityQAHit)}));await page.waitForFunction(action=>window.__trafficQAWorld?.view===(action==='home2'?'home':action),action,{timeout:15000});
   if(action==='home2'||action==='home')await page.waitForFunction(({k,house})=>JSON.parse(localStorage.getItem(k)).house===house,{k:key,house:action==='home2'?1:0},{timeout:6000});destinations.push({action,p});await city(page)}if(hasCleanMap){await page.locator('#cityLabels').tap();await page.waitForFunction(()=>document.querySelector('.marker[data-ready="true"]'),null,{timeout:15000})}return {destinations}});
  if(await page.locator('#modal').isVisible())await page.locator('#close').tap();if(await page.locator('#game').getAttribute('data-view')!=='city')await city(page);if(await page.locator('#cityLabels').count()&&await page.locator('#cityLabels').getAttribute('aria-pressed')==='false')await page.locator('#cityLabels').tap();
  const street=mode==='baseline'?{x:12,z:3}:{x:0,z:0};
  const openEdit=async()=>{await tap(page,'chooseTool');await tap(page,'tool:edit');await frame(page,street,.4)};
  const selectStreet=async()=>{const p=await projectedTap(page,street);await delay(350);assert(await page.locator('[data-action="confirmBuild"]').isVisible(),'initial base street cannot be edited');assert.match(await page.locator('[data-action="confirmBuild"]').innerText(),/Снести/);return p};
  await check('base street can be selected with touch in real editor',async()=>{await openEdit();const p=await selectStreet();await shot(page,'base-road-selected');return {p,hint:await page.locator('.draft').innerText()}});
  if(mode!=='baseline'){
    const endpoints=[{x:0,z:-3},{x:0,z:3}];
    async function roadFacts(){
      const st=await state(page),graph=network(st.town);
      const geo=await page.evaluate(p=>{const w=window.__trafficQAWorld,V=w.focus.constructor,ray=new w.ray.constructor(new V(p.x,20,p.z),new V(0,-1,0));w.group.updateMatrixWorld(true);let hits=[];for(const name of ['town-base-roads','town-custom-roads']){const obj=w.townScene.group.getObjectByName(name);if(obj){const hit=ray.intersectObject(obj,true)[0];if(hit)hits.push({name,y:hit.point.y})}}return hits},{x:0,z:0});
      return {cuts:st.town.baseRoadCuts||[],roads:st.town.roads||[],valid:graph.isSegmentValid(...endpoints),geo};
    }
    async function changed(expect){await delay(500);const f=await roadFacts();assert.equal(f.valid,expect,'live saved graph segment '+JSON.stringify(f));assert.equal(f.geo.length>0,expect,'3D road mesh disagrees with graph '+JSON.stringify(f));return f}
    await check('demolish and restore actual central base graph and 3D surface',async()=>{
      const first=await changed(true);await tap(page,'confirmBuild');const removed=await changed(false);assert(removed.cuts.length>0);await shot(page,'central-road-demolished');await tap(page,'restoreRoad');const restored=await changed(true);await shot(page,'central-road-undo');assert.deepEqual(restored.cuts,first.cuts);return {first,removed,restored};
    });
    await check('base demolition persists after reload; draw actual central replacement',async()=>{
      await frame(page,street,.4);await selectStreet();await tap(page,'confirmBuild');const removed=await changed(false);
      await page.reload();await page.locator('#world canvas').waitFor({timeout:20000});await injectWorld(page);await city(page);const loaded=await changed(false);assert.deepEqual(loaded.cuts,removed.cuts);await shot(page,'central-road-reloaded');
      await tap(page,'chooseTool');await tap(page,'tool:avenue');await frame(page,street,.4);
      await projectedTap(page,{x:0,z:-4});await delay(300);await projectedTap(page,{x:0,z:4});await delay(300);
      assert(await page.locator('[data-action="confirmBuild"]').isVisible(),'replacement preview rejected '+await page.locator('.draft').innerText());
      await tap(page,'confirmBuild');const replaced=await changed(true);assert(replaced.roads.length>loaded.roads.length);await shot(page,'central-road-rebuilt');
      await page.reload();await page.locator('#world canvas').waitFor({timeout:20000});await injectWorld(page);await city(page);const reloaded=await changed(true);assert.deepEqual(reloaded.cuts,replaced.cuts);return {removed,loaded,replaced,reloaded};
    });
  }

  if(mode!=='baseline')await check('inspect real central building, move without losing original home and pet progress, reload',async()=>{
    if(await page.locator('[data-action="leaveBuild"]').isVisible())await tap(page,'leaveBuild');
    const initial=await state(page),home=sites(initial.town).find(p=>p.kind==='player'),old=position(home),l=(await scene(page)).landmarks.find(l=>l.plotId===home.id);assert(l);
    await tap(page,'chooseTool');await tap(page,'tool:inspect');const hit=await markerPoint(page,l);assert(hit,'cannot touch actual central home mesh in inspect mode');
    await page.touchscreen.tap(hit.x,hit.y);await page.locator(`[data-action="move:${home.id}"]`).waitFor({state:'visible',timeout:8000});await shot(page,'home-management');
    assert.equal(await page.locator('#game').getAttribute('data-view'),'city');
    await tap(page,'move:'+home.id);
    let candidates=[];for(let z=-29;z<=29;z+=1)for(let x=-32;x<=32;x+=1){const point={x,z},f=frontage(initial.town,home.kind,point,home.id);if(f.error||!f.site)continue;const d=d2(f.site,old);if(d>9&&d<35)candidates.push({point,site:f.site,d})}
    candidates.sort((a,b)=>a.d-b.d);assert(candidates.length,'no valid move destination in test fixture');
    const target=candidates[0];await frame(page,target.point,.4);await projectedTap(page,target.point);await delay(300);
    assert(await page.locator('[data-action="confirmBuild"]').isVisible(),'valid relocation rejected '+await page.locator('.draft').innerText());await shot(page,'home-relocate-preview');await tap(page,'confirmBuild');
    await delay(600);const moved=await state(page),newHome=sites(moved.town).find(p=>p.id===home.id),next=position(newHome);assert.equal(newHome.kind,home.kind);assert(d2(next,old)>8);assert.equal(newHome.level,home.level);assert.equal(moved.houses[0].level,3);assert.equal(moved.houses[0].feeder,true);assert.equal(moved.record,117);assert.equal(moved.pets.find(p=>p.id==='qa-pet-1').xp,42);
    let geometry=(await scene(page)).meshes.filter(m=>m.name==='town-lot-'+home.id);assert.equal(geometry.length,1);let center={x:(geometry[0].bounds.min[0]+geometry[0].bounds.max[0])/2,z:(geometry[0].bounds.min[2]+geometry[0].bounds.max[2])/2};assert(d2(center,next)<4,'old 3D building remains instead of relocated mesh');await frame(page,next,.35);await shot(page,'home-relocated');
    await page.reload();await page.locator('#world canvas').waitFor({timeout:20000});await injectWorld(page);await city(page);const reloaded=await state(page),addr=sites(reloaded.town).find(p=>p.id===home.id);assert.deepEqual(position(addr),next);assert.equal(reloaded.houses[0].level,3);assert.equal(reloaded.pets.find(p=>p.id==='qa-pet-1').xp,42);return {id:home.id,old,next,target,mesh:geometry[0].name,reloaded:position(addr)}
  });
  await check('browser no JS or HTTP errors',async()=>{assert.deepEqual(errors,[]);assert.deepEqual(httpErrors,[]);return {errors,httpErrors}});
  await ctx.close();console.log(JSON.stringify({failed,version,mode}));process.exitCode=failed?1:0;
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=2}).finally(()=>server.close());
