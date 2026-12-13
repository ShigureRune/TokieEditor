/* Non-destructive look-at solver. Target and camera use Y-up. */
const TokieLookAt=(function createLookAt(){
 const deg=180/Math.PI,rad=1/deg,clamp=v=>Math.max(-1,Math.min(1,v));
 const defaults=()=>({mode:"off",targetId:null,x:0,y:0,z:0,strength:100});
 function normalize(v){
  if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!["mode","targetId","x","y","z","strength","keys"].includes(k))||!["off","point","item"].includes(v.mode))throw Error("invalid look-at settings");
  const p={...defaults(),...v};if(![p.x,p.y,p.z].every(n=>typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<=1e30)||!Number.isFinite(p.strength)||p.strength<0||p.strength>100||p.targetId!==null&&(!Number.isSafeInteger(p.targetId)||p.targetId<=0))throw Error("invalid look-at coordinates or target");
  const keys=v.keys??[];if(!Array.isArray(keys)||keys.length>128)throw Error("invalid look-at keys");
  let prev=-1;p.keys=keys.map(k=>{if(!k||typeof k!=="object"||Array.isArray(k)||Object.keys(k).some(n=>!["time","x","y","z","strength","ease"].includes(n))||!Number.isFinite(k.time)||k.time<0||k.time>1e7||k.time<=prev||!["linear","smooth","hold"].includes(k.ease)||![k.x,k.y,k.z].every(n=>Number.isFinite(n)&&Math.abs(n)<=1e30)||!Number.isFinite(k.strength)||k.strength<0||k.strength>100)throw Error("invalid look-at key");prev=k.time;return {...k};});
  return p;
 }
 function sample(v,time){
  const p=normalize(v),ks=p.keys;if(!Number.isFinite(time))throw Error("invalid look-at time");if(!ks.length)return p;
  const a=ks[0],b=ks.at(-1);let result;
  if(time<=a.time)result=a;else if(time>=b.time)result=b;else{
   const i=ks.findIndex(k=>k.time>=time),l=ks[i-1],r=ks[i];if(time===r.time)result=r;else{
    let t=(time-l.time)/(r.time-l.time);if(l.ease==="hold")t=0;else if(l.ease==="smooth")t=t*t*(3-2*t);
    result=Object.fromEntries(["x","y","z","strength"].map(k=>[k,l[k]+(r[k]-l[k])*t]));
   }
  }
  return {...p,x:result.x,y:result.y,z:result.z,strength:result.strength};
 }
 function remap(v,ids,keepExternal){const p=normalize(v);if(p.mode==="item"&&p.targetId!==null)p.targetId=ids.get(p.targetId)??(keepExternal?p.targetId:null);return p;}
 function target(settings,factor,resolve){const s=normalize(settings);if(s.mode==="off")return null;if(!Number.isFinite(factor)||factor<1)throw Error("invalid compression factor");const p=s.mode==="item"?(s.targetId===null?null:resolve(s.targetId)):{x:0,y:0,z:0};if(!p||![p.x,p.y,p.z].every(Number.isFinite))return null;return {x:p.x+s.x/factor,y:p.y+s.y/factor,z:p.z+s.z/factor};}
 function unit(origin,p){if(!p)return null;const d=[p.x-origin.x,p.y-origin.y,p.z-origin.z],n=Math.hypot(...d);return n>0&&Number.isFinite(n)?d.map(v=>v/n):null;}
 function blend(a,b,t){if(t===1)return b;if(t===0)return a;return a+((((b-a)%360)+540)%360-180)*t;}
 function camera(p,target,strength=100){
  const d=unit(p,target);if(!d||strength===0)return p;const a=(p.rotationZ%360)*rad, x=d[0]*Math.cos(a)+d[1]*Math.sin(a),y=-d[0]*Math.sin(a)+d[1]*Math.cos(a),z=d[2],pitch=Math.asin(clamp(y))*deg,yaw=Math.hypot(x,z)<1e-12?p.rotationY:Math.atan2(-x,-z)*deg,t=strength/100;
  return {...p,rotationX:blend(p.rotationX,pitch,t),rotationY:blend(p.rotationY,yaw,t)};
 }

 return Object.freeze({defaults,normalize,sample,remap,target,camera});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieLookAt;
