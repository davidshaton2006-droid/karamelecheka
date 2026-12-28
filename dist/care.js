// Normalized screen-space interaction. Each stage needs actual movement;
// sample rate alone does not earn progress, nor does a stationary press.
const STAGED=new Set(['wet','wash','rinse']);
const NEEDS={wet:0.8,wash:1.2,rinse:0.8,pet:1.8,brush:1.5};
export function createStroke(mode){return {mode,travel:0,zones:[0,0,0],last:null}}
export function resetStrokePointer(stroke){stroke.last=null}
export function sampleStroke(stroke,{x,y,t}){
  if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(t))return {value:progress(stroke),accepted:false,zone:0};
  const p=stroke.last;stroke.last={x,y,t};
  const zone=Math.min(2,Math.max(0,Math.floor((x+1)*1.5)));
  const value=()=>progress(stroke);
  if(!p||Math.hypot(x,y)>1||Math.hypot(p.x,p.y)>1)return {value:value(),accepted:false,zone};
  const dt=t-p.t,dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy);
  if(dt<=0||dt>350||d<.012||d>.65)return {value:value(),accepted:false,zone};
  // Rinsing follows gravity. Petting favors gentle broad strokes, not rapid taps.
  if((stroke.mode==='wet'||stroke.mode==='rinse')&&(dy<=.008||Math.abs(dx)>dy*1.6))return {value:value(),accepted:false,zone};
  if(stroke.mode==='pet'&&(Math.abs(dx)<Math.abs(dy)*.45||d/dt>.007))return {value:value(),accepted:false,zone};
  const gain=Math.min(d,dt*.0035);
  stroke.travel+=gain;stroke.zones[zone]+=gain;
  return {value:value(),accepted:true,zone};
}
export function progress(stroke){
  if(!STAGED.has(stroke.mode))return Math.min(100,100*stroke.travel/(NEEDS[stroke.mode]||1.5));
  const per=NEEDS[stroke.mode]/3;
  return Math.min(100,100*stroke.zones.reduce((sum,n)=>sum+Math.min(1,n/per),0)/3);
}
export function nextBathMode(mode){return mode==='wet'?'wash':mode==='wash'?'rinse':null}
