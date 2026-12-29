// Real mobile UI regression: editable core addresses, protected services,
// explicit demolition, archive restoration, and no legacy packed city load.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const repo=path.resolve(process.argv[2]||path.join(__dirname,'..')),dist=path.join(repo,'dist');
const key='karamelecheka-v1',types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp'};
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),f=path.resolve(dist,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(dist+'/')){res.writeHead(403);return res.end()}fs.readFile(f,(err,data)=>{if(err){res.writeHead(404);return res.end()}res.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');res.end(data)})});
const all=t=>(t.plots||[]).concat(t.frontages||[]);
const lot=(s,id)=>all(s.town).find(p=>p.id===id);
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port+'/',opts=process.env.QA_CHROMIUM_EXECUTABLE?{executablePath:process.env.QA_CHROMIUM_EXECUTABLE}:{channel:'chrome'};
 const browser=await chromium.launch({...opts,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
  await context.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  const page=await context.newPage(),errors=[],packed=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/world-data\/district-.*\.pack/.test(r.url()))packed.push(r.url())});
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const tap=cmd=>page.locator('[data-action="'+cmd+'"]').first().tap({timeout:12000});
  await page.goto(url);await page.locator('#world canvas').waitFor({timeout:30000});
  await page.locator('.nav [data-go="city"]').tap();await page.waitForFunction(()=>document.querySelector('#game').dataset.view==='city');
  await tap('mayor');await tap('plan');
  const initial=await read(),store=all(initial.town).find(p=>p.kind==='shop'),player=all(initial.town).find(p=>p.kind==='player'),home=all(initial.town).find(p=>p.resident&&!p.removed);
  assert(store&&player&&home,'old source addresses available');
  await tap('manageLot:'+store.id);assert.equal(await page.locator('#modalTitle').innerText(),'Магазин');
  assert.equal(await page.locator('[data-action="askDemolish:'+store.id+'"]').count(),0,'essential service cannot be demolished');
  assert.equal(await page.locator('[data-action="move:'+store.id+'"]').count(),1,'essential service is movable');
  await tap('improve:'+store.id);
  const upgraded=await read();assert.equal(lot(upgraded,store.id).level,store.level+1);assert.equal(upgraded.coins,initial.coins-60*store.level);
  await tap('plan');await tap('manageLot:'+player.id);
  assert.equal(await page.locator('[data-action="askDemolish:'+player.id+'"]').count(),0,'player home protected');
  assert.equal(await page.locator('[data-action="manageHouse:home"]').count(),1,'house progression remains separate');
  await tap('plan');await tap('manageLot:'+home.id);await tap('askDemolish:'+home.id);
  assert.match(await page.locator('#modalTitle').innerText(),/Снести/);assert.match(await page.locator('#modalContent').innerText(),/архив/);
  await tap('manageLot:'+home.id);assert.equal(lot(await read(),home.id).removed,undefined,'cancelling confirmation does not demolish');
  await tap('askDemolish:'+home.id);await tap('demolishLot:'+home.id);
  const archived=lot(await read(),home.id);assert.equal(archived.removed,true);assert.equal(archived.resident.id,home.resident.id);assert.deepEqual(archived.resident.pet,home.resident.pet);
  await tap('restoreLot:'+home.id);const recovered=lot(await read(),home.id);assert.ok(!recovered.removed);assert.deepEqual(recovered.resident,home.resident);assert.equal(recovered.level,home.level);
  await tap('manageLot:'+home.id);await tap('askDemolish:'+home.id);await tap('demolishLot:'+home.id);
  await tap('restoreMove:'+home.id);
  const placement=await page.evaluate(async id=>{
   const resources=performance.getEntriesByType('resource').map(e=>e.name),worldUrl=resources.find(u=>/\/world\.js\?v=\d+$/.test(u)),townUrl=resources.find(u=>/\/town\.js\?v=\d+$/.test(u));if(!worldUrl||!townUrl)throw Error('modules unavailable');
   const {World}=await import(worldUrl),{design}=await import(townUrl),original=World.prototype.updateCamera;World.prototype.updateCamera=function(...args){window.__coreQAWorld=this;return original.apply(this,args)};
   const state=JSON.parse(localStorage.getItem('karamelecheka-v1')),arch=[...state.town.plots,...(state.town.frontages||[])].find(p=>p.id===id);
   const old={x:arch.wx??(arch.x===0?0:Math.sign(arch.x)*(Math.abs(arch.x)+.5)*12),z:arch.wz??arch.z*12};
   for(let x=-45;x<=45;x+=2)for(let z=-42;z<=42;z+=2){const point={x,z},d=design(state.town,{kind:arch.kind,point});if(!d.error&&d.site&&Math.hypot(d.site.x-old.x,d.site.z-old.z)>12)return {point,site:d.site,old}}
   throw Error('no valid alternate address');
  },home.id);
  await page.waitForFunction(()=>window.__coreQAWorld?.sceneReady);
  await page.evaluate(p=>{const w=window.__coreQAWorld,orb=w.cityOrbit();w.followPet=false;w.focus.set(p.x,.14,p.z);w.angle=w.targetAngle=-.26;w.setPinch(36/(2*Math.tan(w.camera.fov*Math.PI/360)*Math.min(1,w.camera.aspect)*orb.distance));w.updateCamera(0)},placement.point);await page.waitForTimeout(450);
  const projected=await page.evaluate(p=>{const w=window.__coreQAWorld,pt=w.projectPoint(p.x,.14,p.z);return {...pt,hit:document.elementFromPoint(pt.x,pt.y)?.closest('#world')!==null}},placement.point);assert.ok(projected.hit,'new address is visible and tappable');await page.touchscreen.tap(projected.x,projected.y);
  await page.locator('[data-action="confirmBuild"]').waitFor({state:'visible',timeout:12000});assert.match(await page.locator('[data-action="confirmBuild"]').innerText(),/Восстановить/);await tap('confirmBuild');
  const moved=lot(await read(),home.id);assert.ok(!moved.removed);assert.deepEqual(moved.resident,home.resident);assert.equal(moved.level,home.level);assert.ok(Math.hypot(moved.wx-placement.old.x,moved.wz-placement.old.z)>10,'canonical site moved to new world coordinates');
  await tap('mayor');await tap('plan');assert.equal(await page.locator('[data-action="manageLot:'+home.id+'"]').count(),1,'exactly one moved active address');assert.equal(await page.locator('[data-action="restoreLot:'+home.id+'"]').count(),0,'no stale archive action');
  for(const kind of ['player','home2','shop','vet','hotel','park'])assert.equal(all((await read()).town).filter(p=>p.kind===kind&&!p.removed).length,1,'required address '+kind+' unique');
  console.log('Archived residence restored via actual ground touch',JSON.stringify({id:home.id,from:placement.old,to:{x:moved.wx,z:moved.wz}}));
  await page.locator('#close').tap();await tap('chooseTool');await tap('tool:inspect');assert.match(await page.locator('#context').innerText(),/Коснись фасада/);await tap('leaveBuild');
  await page.reload();await page.locator('#world canvas').waitFor();await page.locator('.nav [data-go="city"]').tap();
  await page.waitForFunction(()=>document.querySelector('#game').dataset.view==='city');
  const final=await read();assert.equal(lot(final,store.id).level,store.level+1);assert.ok(!lot(final,home.id).removed);assert.deepEqual(lot(final,home.id).resident,home.resident);
  assert.deepEqual(packed,[],'ordinary city entry must not download legacy packed model');
  assert.deepEqual(errors,[]);console.log('Core management UI: protected home/service, service upgrade, demolition cancel, archive recovery, building edit tool, reload persistence, zero packed city requests OK.');
  await context.close();
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
