/* Deterministic floor-contact motion in legacy Y-down project pixels. */
(function(root){
"use strict";
function vertical(t,v,g,h,e){
 if(![t,v,g,h,e].every(Number.isFinite)||t<0||g<0||h<0||e<0||e>1)throw Error("物理演算の値が不正です。");
 if(t===0)return 0;
 if(g===0){if(v<=0||t*v<=h)return t*v;return h-e*(t*v-h);}
 const speed=Math.sqrt(v*v+2*g*h);
 const hit=v>=0?(speed+v===0?0:2*h/(speed+v)):(speed-v)/g;
 if(t<=hit)return Math.min(h,v*t+g*t*t/2);
 let remaining=t-hit,up=e*speed;
 if(up===0)return h;
 const period=2*up/g;
 if(e===1)remaining%=period;
 else {
  const total=period/(1-e);
  if(remaining>=total)return h;
  const n=Math.max(0,Math.floor(Math.log1p(-remaining/total)/Math.log(e)));
  remaining=Math.max(0,remaining-period*(-Math.expm1(n*Math.log(e)))/(1-e));
  up*=Math.pow(e,n);
 }
 return Math.min(h,h-up*remaining+g*remaining*remaining/2);
}
function bake({duration,count,origin,vx=0,vy=0,vz=0,gravity=980,floor=300,bounce=.45,drag=0,spin=0,rotation=0}){
 if(!Array.isArray(origin)||origin.length!==3||![...origin,duration,count,vx,vy,vz,gravity,floor,bounce,drag,spin,rotation].every(Number.isFinite)||duration<=0||!Number.isInteger(count)||count<2||count>64||gravity<0||floor<0||bounce<0||bounce>1||drag<0)throw Error("物理ベイクの設定が不正です。");
 const rows=Array.from({length:count},(_,i)=>{
  const t=duration*i/(count-1),travel=drag===0?t:-Math.expm1(-drag*t)/drag;
  return [origin[0]+vx*travel,origin[1]+vertical(t,vy,gravity,floor,bounce),origin[2]+vz*travel,rotation+spin*t];
 });
 return Object.fromEntries(["x","y","z","rotation"].map((key,j)=>[key,{easing:"linear",values:rows.map(r=>r[j])}]));
}
const api=Object.freeze({vertical,bake});if(typeof module==="object"&&module.exports)module.exports=api;else root.TokiePhysics=api;
})(globalThis);
