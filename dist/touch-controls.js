// Pointer state machine. Camera gestures are independent of care gestures.
const between=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const pair=points=>{const [a,b]=Array.from(points.values());return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,between(a,b)),angle:Math.atan2(b.y-a.y,b.x-a.x)}};
const point=e=>({x:e.clientX,y:e.clientY});
const turn=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const DRAG=8;

/**
 * One pointer pans city/park and rotates other scenes. Two pointers pan,
 * pinch and twist cumulatively; a multi-touch sequence never becomes a tap.
 * Care uses one designated pointer and cannot be accidentally paid twice.
 */
export function bindTouchControls({canvas,getWorld,gestureActive=()=>false,careDown=()=>{},careMove=()=>{},careUp=()=>{},onTap=()=>{}}){
  const points=new Map();let sequence=null,primary=null,multi=false,dragged=false,prevPair=null,origin=null,previous=null;
  function capture(id){try{canvas.setPointerCapture?.(id)}catch{}}
  function release(id){try{if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id)}catch{}}
  function clear(){sequence=null;primary=null;multi=false;dragged=false;prevPair=null;origin=null;previous=null}
  function down(e){
    if(e.target?.closest?.('button')||(e.pointerType==='mouse'&&e.button!==0)||points.has(e.pointerId))return;
    if(e.cancelable)e.preventDefault();
    const p=point(e);points.set(e.pointerId,p);capture(e.pointerId);
    if(points.size===1){sequence=gestureActive()?'care':'camera';primary=e.pointerId;origin=p;previous=p;multi=false;dragged=false;prevPair=null;if(sequence==='care')careDown(e);return}
    multi=true;dragged=true;if(sequence==='camera'&&points.size===2)prevPair=pair(points);
  }
  function move(e){
    if(!points.has(e.pointerId))return;
    if(e.cancelable)e.preventDefault();
    const p=point(e);points.set(e.pointerId,p);
    if(sequence==='care'){if(e.pointerId===primary)careMove(e);return}
    const world=getWorld();if(!world||sequence!=='camera')return;
    if(points.size===2){
      const next=pair(points);if(prevPair){
        world.setPinch?.((world.getZoomScale?.()??1)*prevPair.d/next.d);
        world.panByPixels?.(next.x-prevPair.x,next.y-prevPair.y);
        const rotation=turn(next.angle,prevPair.angle);
        if(Number.isFinite(rotation)&&Math.abs(rotation)>.002){if(world.rotateAngle)world.rotateAngle(rotation);else world.rotate?.(2*rotation)}
      }
      prevPair=next;return;
    }
    if(points.size>2||!previous)return;
    const delta={x:p.x-previous.x,y:p.y-previous.y};
    if(!dragged&&!multi&&between(origin,p)<DRAG)return;
    dragged=true;previous=p;
    if(world.view==='city'||world.view==='park')world.panByPixels?.(delta.x,delta.y);
    else world.rotate?.(delta.x/140);
  }
  function finish(e,cancel=false){
    if(!points.has(e.pointerId))return;
    if(e.cancelable)e.preventDefault();
    const wasPrimary=e.pointerId===primary;points.delete(e.pointerId);release(e.pointerId);
    if(sequence==='care'&&wasPrimary){careUp(e,cancel);primary=null;}
    else if(sequence==='camera'&&wasPrimary&&!cancel&&!multi&&!dragged&&!points.size&&origin&&between(origin,point(e))<DRAG)onTap(e);
    if(points.size===0){clear();return}
    // Rebase after fingers are lifted; no jump and no accidental tap.
    if(sequence==='camera'){multi=true;dragged=true;prevPair=points.size===2?pair(points):null;if(points.size===1){previous=Array.from(points.values())[0];origin=previous}}
  }
  const up=e=>finish(e),cancel=e=>finish(e,true),lost=e=>finish(e,true);
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',cancel);canvas.addEventListener('lostpointercapture',lost);
  function wheel(e){if(gestureActive())return;if(e.cancelable)e.preventDefault();const w=getWorld();if(w?.setPinch)w.setPinch((w.getZoomScale?.()??1)*Math.exp(e.deltaY*.0012));}
  canvas.addEventListener('wheel',wheel,{passive:false});
  return ()=>{for(const id of points.keys())release(id);points.clear();clear();canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',cancel);canvas.removeEventListener('lostpointercapture',lost);canvas.removeEventListener('wheel',wheel);};
}
