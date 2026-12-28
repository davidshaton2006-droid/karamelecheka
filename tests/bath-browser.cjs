// Run against a local dist server with playwright-core and installed Chrome.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');

async function run(browser){
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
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
 await tap('leaveBuild');await tap('mayor');await tap('plan');
 const balance=Number(await page.innerText('#coins'));
 await tap('lot:plot:0:-2');await tap('construct:clinic|plot:0:-2');
 assert.equal(Number(await page.innerText('#coins')),balance-185);
 await page.reload();
 await page.waitForFunction(v=>Number(document.querySelector('#coins').textContent)===v,balance-185);
 console.log('Chrome: fetch cancel + return, food, arcade, city tools and clinic payment OK');
 assert.deepEqual(errors,[]);
 console.log('Chrome 390x844: cancel, 4 bath stages, 3 zones, one reward, reload OK');
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{await run(browser)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
