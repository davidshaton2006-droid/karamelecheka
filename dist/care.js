// Stroke motion is normalized by the visible body scale. A hit-tested surface
// is required by the game; the ellipse check is retained only for pure legacy tests.
// Each stage needs actual movement;
// sample rate alone does not earn progress, nor does a stationary press.
const STAGED=new Set(['wet','wash','rinse','dry']);
const NEEDS={wet:0.8,wash:1.2,rinse:0.8,dry:1.35,pet:1.8,brush:1.5};
export function createStroke(mode){return {mode,travel:0,zones:[0,0,0],last:null}}
export function resetStrokePointer(stroke){stroke.last=null}
export function sampleStroke(stroke,{x,y,t,contact,zone:hitZone}){
  if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(t))return {value:progress(stroke),accepted:false,zone:0};
  const p=stroke.last;
  const zone=Number.isInteger(hitZone)&&hitZone>=0&&hitZone<=2?hitZone:Math.min(2,Math.max(0,Math.floor((x+1)*1.5)));
  const hit=contact===true||(contact===undefined&&Math.hypot(x,y)<=1);
  if(!hit){stroke.last=null;return {value:progress(stroke),accepted:false,zone}}
  stroke.last={x,y,t};
  const value=()=>progress(stroke);
  if(!p)return {value:value(),accepted:false,zone};
  const dt=t-p.t,dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy);
  if(dt<=0||dt>350||d<.012||d>.65)return {value:value(),accepted:false,zone};
  // Rinsing follows gravity. Petting favors gentle broad strokes, not rapid taps.
  if((stroke.mode==='wet'||stroke.mode==='rinse')&&(dy<=.008||Math.abs(dx)>dy*1.6))return {value:value(),accepted:false,zone};
  if(stroke.mode==='pet'&&(Math.abs(dx)<Math.abs(dy)*.45||d/dt>.007))return {value:value(),accepted:false,zone};
  const gain=Math.min(d,dt*.0035);
  stroke.travel+=gain;stroke.zones[zone]+=gain;
  return {value:value(),accepted:true,zone,direction:{x:dx/d,y:dy/d},strength:Math.max(.2,Math.min(1,gain/.12))};
}
export function progress(stroke){
  if(!STAGED.has(stroke.mode))return Math.min(100,100*stroke.travel/(NEEDS[stroke.mode]||1.5));

  return Math.min(100,100*stroke.zones.reduce((sum,n,i)=>sum+bathCoverage(stroke,i),0)/3);
}
export function bathCoverage(stroke,zone){
  return Math.min(1,stroke.zones[zone]/(NEEDS[stroke.mode]/3));
}
export function nextBathMode(mode){return ({wet:'wash',wash:'rinse',rinse:'dry'})[mode]??null}

// Contact hold timers pay for actual elapsed contact, independent of frame rate.
export function holdProgress(elapsed,contact,mode){return contact&&Number.isFinite(elapsed)&&elapsed>0?Math.min(elapsed,180)/(mode==='sleep'?22:26):0}
// Ball is released once, not paid for shaking a finger in place.
export function scoreThrow(origin,end,now,scale=1){if(!origin||!end)return null;const dx=end.x-origin.x,dy=end.y-origin.y,d=Math.hypot(dx,dy)/Math.max(.5,scale),dt=now-origin.t;if(dt<70||dt>1500||d<45||d/dt<.10)return null;const length=Math.hypot(dx,dy);return {direction:{x:dx/length,y:dy/length},strength:Math.min(1,d/160)}}
