// Run against a local dist server with playwright-core and installed Chrome.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');

async function run(browser){
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
 await page.goto('http://127.0.0.1:8080/');
 await page.waitForSelector('#world canvas');
 await page.waitForLoadState('networkidle');
 const wash=page.locator('.action[data-action="wash"]');
 await page.locator('.action[data-action="careMenu"]').tap();
 await wash.tap();
 await page.locator('#cancelGesture').tap();
 assert.equal(await page.innerText('#coins'),'350');
 await page.locator('.action[data-action="careMenu"]').tap();
 await wash.tap();
 await page.waitForFunction(()=>document.querySelector('#gestureTitle').textContent.startsWith('1/4'));
 await page.evaluate(async()=>{
  const q=s=>document.querySelector(s),world=q('#world');
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const pointer=(type,x,y)=>world.dispatchEvent(new PointerEvent('pointer'+type,{
   clientX:x,clientY:y,pointerId:77,pointerType:'touch',bubbles:true,cancelable:true
  }));
  const bars=[...document.querySelectorAll('.care-coverage i')];
  const stage=()=>q('#gesture').hidden?5:Number(q('#gestureTitle').textContent[0]);
  const progress=()=>q('#gestureProgress').value;
  await wait(400);
  const bottom=q('#gesture').getBoundingClientRect().top;
  // Find vertical runs on the visible silhouette via the actual contact labels.
  function findPaths(){
   const paths=[[],[],[]];
   for(let x=45;x<355;x+=14){
    let last=-1,run=[];
    for(let y=105;y<bottom-5;y+=12){
     pointer('down',x,y);
     const zone=bars.findIndex(bar=>bar.classList.contains('active'));
     pointer('up',x,y);
     if(last!==zone)run=[];
     last=zone;
     if(zone<0)continue;
     run.push([x,y]);
     if(run.length>paths[zone].length)paths[zone]=run;
    }
   }
   return paths;
  }
  let paths=findPaths();
  for(let n=1;n<=4;n++){
   if(stage()!==n||q('#coins').textContent!=='350')throw Error('Early reward or invalid stage '+n);
   for(let attempt=0;attempt<24&&stage()===n;attempt++){
    if(attempt===9||attempt===18)paths=findPaths();
    const zone=bars.findIndex(bar=>parseFloat(bar.style.getPropertyValue('--coverage'))<100);
    const path=paths[zone];
    if(!path||path.length<2)throw Error('No visible stroke for zone '+zone);
    const [x,y]=path[0];
    pointer('down',x,y);
    for(const [px,py] of path.slice(1)){
     await wait(55);
     pointer('move',px,py);
     if(stage()!==n||parseFloat(bars[zone].style.getPropertyValue('--coverage'))>=100)break;
    }
    pointer('up',x,y);
   }
   if(stage()!==n+1)throw Error('Stalled at '+n+' with '+progress());
  }
 });
 assert.equal(await page.innerText('#coins'),'362');
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#coins').textContent==='362');
 const tap=key=>page.locator('[data-action="'+key+'"]').tap({timeout:10000});
 const nav=key=>page.locator('.nav [data-tab="'+key+'"]').tap();
 await tap('quickBall');
 await page.locator('#cancelGesture').tap();
 assert.equal(await page.innerText('#coins'),'362');
 await tap('quickBall');
 await page.waitForFunction(()=>document.querySelector('#gesture').hidden);
 assert.equal(await page.innerText('#coins'),'374');
 await tap('careMenu');await tap('feed');
 await page.waitForFunction(()=>document.querySelector('#gesture').hidden);
 assert.equal(await page.innerText('#coins'),'386');
 await nav('games');await tap('blocks');
 await page.locator('[data-piece="0"]').tap();
 await page.locator('[data-cell="0"]').tap();
 assert.ok(await page.locator('#board .filled').count());
 await page.locator('#close').tap();
 await nav('games');await tap('pairs');
 await tap('pair:0');await tap('pair:1');
 await page.locator('#close').tap();
 await nav('games');await tap('speed');
 for(let i=0;i<10;i++)await tap('hit:'+i);
 await page.locator('#close').tap();
 await page.locator('.nav [data-go="city"]').tap();
 await page.waitForSelector('#cityLoading',{state:'hidden'});
 await tap('chooseTool');await tap('tool:avenue');
 await page.waitForSelector('.buildbar');
 const balance=Number(await page.innerText('#coins'));
 const canvas=await page.locator('#world canvas').boundingBox();
 const touch=(x,y)=>page.touchscreen.tap(canvas.x+canvas.width*x,canvas.y+canvas.height*.5+y);
 await touch(.36,0);await touch(.81,0);
 const straight=Number((await page.innerText('[data-action="confirmBuild"]')).match(/\d+/)[0]);
 await touch(.81,-70);
 await tap('undoPoint');
 await touch(.81,-70);
 const price=Number((await page.innerText('[data-action="confirmBuild"]')).match(/\d+/)[0]);
 assert(price>straight&&price<110);
 assert.equal(Number(await page.innerText('#coins')),balance);
 await tap('confirmBuild');
 await tap('chooseTool');await tap('tool:clinic');
 assert.equal(Number(await page.innerText('#coins')),balance-price);
 await page.waitForSelector('.draft strong');
 await touch(.56,22);
 console.log('Clinic preview',canvas,price,await page.innerText('.draft'));
 await tap('confirmBuild');
 const paid=balance-185-price;
 assert.equal(Number(await page.innerText('#coins')),paid);
 await tap('chooseTool');await tap('tool:edit');
 await touch(.55,0);
 await tap('redraw');
 await touch(.72,0);
 await tap('confirmBuild');
 assert(Number(await page.innerText('#coins'))<paid);
 await tap('restoreRoad');
 assert.equal(Number(await page.innerText('#coins')),paid);
 await touch(.55,0);await tap('confirmBuild');await tap('restoreRoad');
 await tap('chooseTool');await tap('tool:housing');
 await touch(.56,-25);
 console.log('Zone preview',await page.innerText('.draft'));
 await tap('confirmBuild');
 console.log('Chrome: edit, demolish, undo, zone designation OK');
 await tap('leaveBuild');
 await page.locator('#dispatchHint').tap();
 await page.locator('[data-action^="dispatch:"]').first().tap();
 await page.waitForFunction(v=>Number(document.querySelector('#coins').textContent)>v,paid,{timeout:60000});
 const after=Number(await page.innerText('#coins'));
 await page.reload();
 await page.waitForFunction(v=>Number(document.querySelector('#coins').textContent)===v,after);
 await page.locator('.nav [data-go="city"]').tap();
 await page.waitForSelector('#cityLoading',{state:'hidden'});
 await tap('mayor');await tap('plan');
 await page.locator('[data-action="manageLot:site-1"], [data-action="lot:site-1"]').tap();
 assert.equal(await page.innerText('#modalTitle'),'Ветклиника');
 await page.locator('#close').tap();
 await page.waitForFunction(()=>document.querySelector('#dispatchHint')&&!document.querySelector('#dispatchHint').hidden);
 await tap('mayor');
 await tap('districts');
 await page.waitForFunction(()=>document.querySelector('#modalContent')?.textContent.includes('Свободных зон пока нет'),null,{timeout:55000});
 await page.locator('#close').tap();await tap('mayor');await tap('plan');
 await page.locator('[data-action="manageLot:site-2"], [data-action="lot:site-2"]').tap();
 await tap('commute:site-2');
 console.log('Chrome: automatic occupation, employment and commute view OK');
 console.log('Chrome: free street, curve, undo, clinic placement, city dispatch, reload OK');

 assert.deepEqual(errors,[]);
 console.log('Chrome 390x844: cancel, 4 bath stages, 3 zones, one reward, reload OK');
}
(async()=>{
 const opts=process.env.QA_CHROMIUM_EXECUTABLE?{executablePath:process.env.QA_CHROMIUM_EXECUTABLE}:{channel:'chrome'};
 const browser=await chromium.launch({...opts,args:['--enable-unsafe-swiftshader']});
 try{await run(browser)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
