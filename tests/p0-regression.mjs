import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from '../dist/vendor/three.module.js';

// Exercise the real renderer through World, forcing WebGL creation to fail.
// Canvas/DOM are a minimal in-memory adapter; Three.js and all rasterization
// logic are the shipped implementation. This is not a GPU/device benchmark.
function canvasHost() {
  let lastImage = null;
  const ctx = {
    createImageData: (width,height) => ({width,height,data:new Uint8ClampedArray(width*height*4)}),
    putImageData: image => { lastImage = image; },
  };
  return {
    style:{},
    getContext: type => type === '2d' ? ctx : null,
    addEventListener(){},
    removeEventListener(){},
    get lastImage(){return lastImage;},
  };
}
async function worldHarness(){
  globalThis.document = {
    createElement: () => canvasHost(),
    createElementNS: () => canvasHost(),
  };
  globalThis.window = {devicePixelRatio:1};
  globalThis.ResizeObserver = class {observe(){}};
  globalThis.requestAnimationFrame = () => 0;
  let {World} = await import('../dist/world.js');
  const el = {clientWidth:100,clientHeight:100,dataset:{},appendChild(){}};
  const world = new World(el,{},()=>{});
  assert.equal(el.dataset.renderMode,'software-3d','WebGL failure must select canvas fallback');
  return {world,el};
}
test('fallback rasterizes actual nondegenerate triangles in both windings', async () => {
  const {world} = await worldHarness();
  const scene = new T.Scene();
  scene.background = new T.Color('#000');
  const camera = new T.PerspectiveCamera(60,1,.1,10);
  camera.position.z = 3;
  camera.lookAt(0,0,0);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    -.75,-.75,0, .75,-.75,0, 0,.75,0,
  ],3));
  const mesh = new T.Mesh(geometry,new T.MeshBasicMaterial({color:'#ff0000'}));
  scene.add(mesh);
  for(const order of [[0,1,2],[0,2,1]]){
    geometry.setIndex(order);
    world.renderer.lastDraw = -Infinity;
    assert.equal(world.renderer.render(scene,camera),true,'draw should complete without throwing');
    const image=world.renderer.domElement.lastImage;
    assert.ok(image,'canvas received a frame');
    const p=(Math.floor(image.height/2)*image.width+Math.floor(image.width/2))*4;
    assert.ok(image.data[p]>100 && image.data[p+1]===0 && image.data[p+2]===0,
      'triangle center must actually contain foreground pixels, not just a successful return');
    assert.deepEqual([...image.data.slice(0,4)],[0,0,0,255],'background remains visible outside triangle');
  }
});
test('city frame cache invalidates when canvas size changes even at unchanged aspect',async()=>{
  const {world,el}=await worldHarness();
  world.view='city';
  world.lastCityFrame='unchanged-angle-and-aspect';
  el.clientWidth=200;el.clientHeight=200;
  world.resize();
  assert.notEqual(world.lastCityFrame,'unchanged-angle-and-aspect',
    'after resize, a static city must be redrawn; size may change without aspect changing');
});

const HOUR=3600000, START=Date.UTC(2026,0,1);
const makePet = (patch={})=>({
  id:'p1',species:'cat',name:'Карамелька',breed:'Домашняя',coat:'Карамельный',
  trait:'Ласковый',house:0,age:.6,xp:7,needs:{food:55,water:60,clean:80,mood:65,health:90},
  location:'home',missing:false,hotelUntil:0,outfit:'Без одежды',care:0,...patch,
});
function fixture(patch={},house={}){
  return {
    coins:215,last:START,pets:[makePet(patch)],active:'p1',house:0,
    houses:[{name:'Мой домик',level:1,feeder:false,waterer:false,bed:false,toy:false,unlocked:true,...house},
      {name:'Садовый домик',level:1,feeder:false,waterer:false,bed:false,toy:false,unlocked:false}],
    tasks:{day:'2026-01-01',counts:{},claimed:[]},
    lifetime:{care:0,earned:0,walk:0,blocks:0},inventory:['Без одежды'],record:0,block:null,
  };
}
let sim;
async function simulator(){
  if(sim)return sim;
  if(process.env.BASELINE_028==='1'){
    // Explicit, local baseline mode to demonstrate known failures on SHA 135ce1b.
    // Execute the exact original tick function with a controlled clock.
    // Never use this path in CI or to accept the 0.2.9 implementation.
    const js=await readFile(new URL('../dist/game.js',import.meta.url),'utf8');
    const body=js.slice(js.indexOf('function tick('),js.indexOf('let absent='));
    assert.ok(body.startsWith('function tick(')&&body.includes('p.needs.health'));
    const tick=new Function('s','Date','clamp','hours','offline',body+';tick(hours,offline);');
    sim=(state,{from,to,offline})=>tick(state,{now:()=>to},x=>Math.max(0,Math.min(100,x)),(to-from)/HOUR,offline);
  }else{
    ({simulate:sim}=await import('../dist/simulation.js'));
    assert.equal(typeof sim,'function');
  }
  return sim;
}
async function advance(data,intervals,offline=true){
  const run=await simulator();let state=structuredClone(data),from=START;
  for(const hours of intervals){
    const to=from+hours*HOUR;
    run(state,{from,to,offline});
    from=to;
  }
  return state.pets[0];
}
function sameProgress(a,b){
  for(const key of ['food','water','clean','mood','health']){
    assert.ok(Math.abs(a.needs[key]-b.needs[key])<1e-6,
      key+': one long interval '+a.needs[key]+' vs split '+b.needs[key]);
  }
  assert.ok(Math.abs(a.age-b.age)<1e-9,'age should follow elapsed time rather than batching');
  assert.equal(a.missing,b.missing,'missing status must be independent of batching');
  assert.equal(a.location,b.location);
  assert.equal(a.hotelUntil,b.hotelUntil);
}
test('absence: 24 hourly intervals equal one 24h interval, including lost pet',async()=>{
  const data=fixture();
  const long=await advance(data,[24]),short=await advance(data,Array(24).fill(1));
  assert.equal(long.missing,true,'one full absence can cause recoverable missing state');
  assert.equal(short.missing,true,'splitting absence must not avoid missing state');
  sameProgress(long,short);
});
test('automatic devices: 72h supply cannot renew merely because time is split',async()=>{
  const data=fixture({needs:{food:85,water:85,clean:100,mood:100,health:100}},{feeder:true,waterer:true});
  const long=await advance(data,[80]),short=await advance(data,Array(80).fill(1));
  assert.ok(long.needs.food<85&&long.needs.water<85,'food and water must decay once the 72h supply expires');
  assert.ok(short.needs.food<85&&short.needs.water<85,'hourly ticks must not reset the supply');
  sameProgress(long,short);
});
test('hotel: paid care before expiry is applied even when return occurs within one long tick',async()=>{
  const data=fixture({location:'hotel',hotelUntil:START+8*HOUR,needs:{food:18,water:20,clean:24,mood:25,health:70}});
  const long=await advance(data,[12]),short=await advance(data,[8,4]);
  assert.equal(long.location,'home');assert.equal(long.hotelUntil,0);
  assert.ok(long.needs.food>75&&long.needs.water>75,'the hotel interval supplies care before ordinary decay resumes');
  assert.ok(long.age>data.pets[0].age,'pet ages while staying at a hotel');
  sameProgress(long,short);
});
test('legacy save survives simulation + persistence + reopen without balance or inventory reset',{skip:process.env.BASELINE_028==='1'},async()=>{
  const {openSaveStore}=await import('../dist/save-store.js');
  const saved=fixture({xp:144,care:32,name:'Мурка'},{feeder:true});
  saved.coins=987; saved.inventory.push('Мятный шарф');
  const data=new Map([['karamelecheka-v1',JSON.stringify(saved)]]);
  const storage={
    getItem:key=>data.get(key)??null,
    setItem:(key,value)=>data.set(key,String(value)),
    removeItem:key=>data.delete(key),
  };
  let now=START;
  const options={storage,fresh:()=>fixture(),newPet:()=>makePet(),now:()=>now};
  const store=await openSaveStore(options);
  assert.equal(store.state.coins,987);
  assert.equal(store.state.pets[0].id,'p1');
  const run=await simulator(); now+=2*HOUR;
  run(store.state,{from:START,to:now,offline:true});
  store.state.last=now;
  assert.equal(store.save(store.state),true);
  const reloaded=await openSaveStore(options);
  assert.equal(reloaded.state.coins,987);
  assert.equal(reloaded.state.pets[0].name,'Мурка');
  assert.equal(reloaded.state.pets[0].xp,144);
  assert.equal(reloaded.state.pets[0].care,32);
  assert.ok(reloaded.state.inventory.includes('Мятный шарф'));
  assert.equal(reloaded.state.pets[0].absenceHours,2,'offline counter survives reload');
  assert.equal(reloaded.state.houses[0].feederUntil,START+72*HOUR,'device expiry survives reload');
  assert.ok(Math.abs(reloaded.state.pets[0].needs.food-store.state.pets[0].needs.food)<1e-6,
    'simulated progress must survive persistence');
});

test('seeded timeline partition property: 1000 mixed online/offline multi-pet scenarios',
    {skip:process.env.BASELINE_028==='1'},async()=>{
  const run=await simulator();
  let seed=7313;
  const rand=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)|0;
    return (seed>>>0)/4294967296;
  };
  for(let trial=0;trial<1000;trial++){
    const offline=trial%2===0;
    const duration=(rand()*200+.01)*HOUR;
    const state=fixture();
    state.houses=state.houses.map(house=>{
      const h={...house,feeder:rand()>.5,waterer:rand()>.5};
      // Mix legacy auto-device purchases and partially depleted supplies.
      for(const field of ['feeder','waterer']){
        if(h[field]&&rand()>.5)h[field+'Until']=START+(rand()*96-12)*HOUR;
      }
      return h;
    });
    state.pets=Array.from({length:3},(_,n)=>{
      const hotel=rand()<.4;
      return makePet({
        id:'p'+n,house:rand()>.65?1:0,age:rand()*18,
        needs:Object.fromEntries(['food','water','clean','mood','health'].map(k=>[k,rand()*100])),
        trait:rand()>.5?'Независимый':'Ласковый',
        location:hotel?'hotel':'home',hotelUntil:hotel?START+rand()*duration:0,
        missing:!hotel&&rand()<.1,absenceHours:rand()*40,
      });
    });
    const once=structuredClone(state),split=structuredClone(state);
    const end=START+duration;
    run(once,{from:START,to:end,offline});
    let from=START;
    while(from<end){
      const to=Math.min(end,from+(rand()*4+.01)*HOUR);
      run(split,{from,to,offline});
      from=to;
    }
    try{
      for(let n=0;n<once.pets.length;n++){
        const a=once.pets[n],b=split.pets[n];
        sameProgress(a,b);
        assert.ok(Math.abs(a.absenceHours-b.absenceHours)<1e-7,'absence duration must match');
        if(!offline)assert.equal(a.absenceHours,0,'online time resets accumulated absence');
      }
      assert.deepEqual(once.houses,split.houses,'same absolute device expiry timestamps');
    }catch(error){
      throw new Error('seed=7313 trial='+trial+' offline='+offline+' duration='+duration/HOUR+'h',{cause:error});
    }
  }
});
