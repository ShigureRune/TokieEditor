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

// Fixed-axis convex proxy shapes. Each shape is an axis-aligned core plus a spherical radius.
// The Minkowski difference of any two supported cores is another axis-aligned box.
function collider(b){
 const shape=b.shape??"sphere";
 const dim=x=>Number.isFinite(x)&&x>=1&&x<=10000;
 if(shape==="box"){
  if(!Array.isArray(b.halfExtents)||b.halfExtents.length!==3||!b.halfExtents.every(dim))throw Error("箱の半サイズが不正です。");
  return {core:[...b.halfExtents],r:0,min:Math.min(...b.halfExtents)};
 }
 if(!["sphere","capsule"].includes(shape)||!dim(b.radius))throw Error("衝突形状・半径が不正です。");
 const h=shape==="capsule"?b.halfHeight:0;
 if(!Number.isFinite(h)||h<0||h>10000)throw Error("カプセルの軸半長が不正です。");
 return {core:[0,h,0],r:b.radius,min:b.radius};
}
function shapeContact(a,b){
 const dx=b.p[0]-a.p[0],dy=b.p[1]-a.p[1],dz=b.p[2]-a.p[2],r=a.r+b.r;
 const ex=a.core[0]+b.core[0],ey=a.core[1]+b.core[1],ez=a.core[2]+b.core[2];
 const ax=Math.abs(dx),ay=Math.abs(dy),az=Math.abs(dz);
 if(ax>=ex+r||ay>=ey+r||az>=ez+r)return null;
 const qx=Math.max(0,ax-ex),qy=Math.max(0,ay-ey),qz=Math.max(0,az-ez),len=Math.hypot(qx,qy,qz);
 if(len>0){
  if(len>=r)return null;
  return {n:[Math.sign(dx)*qx/len,Math.sign(dy)*qy/len,Math.sign(dz)*qz/len],depth:r-len};
 }
 // Center lies inside the combined core; take nearest outward face.
 const gaps=[ex-ax,ey-ay,ez-az],d=[dx,dy,dz],k=gaps.indexOf(Math.min(...gaps)),depth=gaps[k]+r;
 if(depth<=0)return null;
 const n=[0,0,0];n[k]=d[k]<0?-1:1;return {n,depth};
}
// Bounded, deterministic translation-only solver in uncompressed legacy coordinates.

function bakeCollisions({duration,count,gravity=980,floor=540,bounce=.45,friction=.25,bodies}){
 if(![duration,count,gravity,floor,bounce,friction].every(Number.isFinite)||duration<=0||duration>20||!Number.isInteger(count)||count<2||count>64||gravity<0||gravity>100000||Math.abs(floor)>1e12||bounce<0||bounce>1||friction<0||friction>1||!Array.isArray(bodies)||bodies.length<2||bodies.length>24)throw Error("衝突ベイクの設定が不正です（2〜24体・20秒以内）。");
 const seen=new Set(),rows=bodies.map(b=>{
  if(!b||!Number.isSafeInteger(b.id)||seen.has(b.id)||!Array.isArray(b.origin)||b.origin.length!==3||!Array.isArray(b.velocity)||b.velocity.length!==3||![...b.origin,...b.velocity,b.mass].every(Number.isFinite)||b.origin.some(x=>Math.abs(x)>1e12)||b.velocity.some(x=>Math.abs(x)>100000)||b.mass<0||b.mass>10000||b.mass>0&&b.mass<.01)throw Error("衝突物体の設定が不正です。");
  seen.add(b.id);const inv=b.mass===0?0:1/b.mass,shape=collider(b),extentY=shape.core[1]+shape.r;
  if(inv&&b.origin[1]+extentY>floor+1e-7)throw Error("動く物体が床より下にあります。");
  return {id:b.id,p:[...b.origin],v:inv?[...b.velocity]:[0,0,0],...shape,extentY,inv,samples:[]};
 }).sort((a,b)=>a.id-b.id);
 const dynamic=rows.filter(b=>b.inv);if(!dynamic.length)throw Error("動く物体を1体以上指定してください。");
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){const a=rows[i],b=rows[j];if((a.inv||b.inv)&&(shapeContact(a,b)?.depth??0)>1e-7)throw Error("初期位置で物体が重なっています。半径または位置を調整してください。");}
 const speed=Math.max(...dynamic.map(b=>Math.hypot(...b.v)+Math.sqrt(2*gravity*Math.max(0,floor-b.extentY-b.p[1]))+gravity/120));
 const minRadius=Math.min(...rows.map(b=>b.min)),hz=Math.max(120,Math.ceil(4*speed/minRadius));
 if(hz>480)throw Error("速度に対して衝突半径が小さすぎます。半径・重力・初速を調整してください。");
 const interval=duration/(count-1),steps=Math.ceil(interval*hz),dt=interval/steps;
 function floorContact(b){
  if(!b.inv||b.p[1]+b.extentY<floor)return;
  b.p[1]=floor-b.extentY;
  if(b.v[1]<=0)return;
  const impact=b.v[1],e=impact<Math.max(2,gravity*dt*2)?0:bounce;
  b.v[1]=-impact*e;
  const tang=Math.hypot(b.v[0],b.v[2]),factor=tang?Math.max(0,1-friction*(1+e)*impact/tang):0;b.v[0]*=factor;b.v[2]*=factor;
 }
 function contact(a,b){
  const sum=a.inv+b.inv;if(!sum)return;
  const hit=shapeContact(a,b);if(!hit)return;
  const {n,depth}=hit;
  for(let k=0;k<3;k++){a.p[k]-=n[k]*depth*a.inv/sum;b.p[k]+=n[k]*depth*b.inv/sum;}
  const rel=b.v.map((x,k)=>x-a.v[k]),vn=rel.reduce((s,x,k)=>s+x*n[k],0);if(vn>=0)return;
  const e=-vn<Math.max(2,gravity*dt*2)?0:bounce,j=-(1+e)*vn/sum;
  const tangent=rel.map((x,k)=>x-vn*n[k]),tl=Math.hypot(...tangent),jt=tl?Math.min(tl/sum,friction*j):0;
  for(let k=0;k<3;k++){const impulse=j*n[k]-(tl?jt*tangent[k]/tl:0);a.v[k]-=impulse*a.inv;b.v[k]+=impulse*b.inv;}
 }
 for(let sample=0;sample<count;sample++){
  if(sample)for(let s=0;s<steps;s++){
   for(const b of dynamic){b.v[1]+=gravity*dt;for(let k=0;k<3;k++)b.p[k]+=b.v[k]*dt;}
   for(let iter=0;iter<6;iter++){for(const b of dynamic)floorContact(b);for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++)contact(rows[i],rows[j]);}
   for(const b of dynamic)floorContact(b);
  }
  for(const b of dynamic){if(b.p.some(x=>!Number.isFinite(x)||Math.abs(x)>1e12))throw Error("物理演算の座標範囲を超えました。");b.samples.push([...b.p]);}
 }
 return dynamic.map(b=>({id:b.id,animation:Object.fromEntries(["x","y","z"].map((k,i)=>[k,{easing:"linear",values:b.samples.map(p=>p[i])}]))}));
}
const api=Object.freeze({vertical,bake,bakeCollisions});if(typeof module==="object"&&module.exports)module.exports=api;else root.TokiePhysics=api;
})(globalThis);
