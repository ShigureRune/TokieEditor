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

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],minus=(a,b)=>a.map((v,i)=>v-b[i]),addScaled=(a,b,t)=>a.map((v,i)=>v+b[i]*t),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),norm=a=>Math.hypot(...a);
const identity=[[1,0,0],[0,1,0],[0,0,1]];
function rotationAxes(e){
 const [x,y,z]=e.map(v=>(v%360)*Math.PI/180),a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),f=Math.cos(z),g=Math.sin(z);
 return [[f*c,g*c,-d],[f*d*b-g*a,g*d*b+f*a,c*b],[f*d*a+g*b,g*d*a-f*b,c*a]];
}
function rotationAt(b,t){
 const ks=b.rotations;
 if(ks){const u=clamp(t,0,1)*(ks.length-1),i=Math.min(ks.length-2,Math.floor(u)),f=u-i;b.axes=rotationAxes(ks[i].map((v,k)=>v+(ks[i+1][k]-v)*f));}
 const a=b.axes;
 b.extents=[0,1,2].map(k=>b.r+b.core.reduce((s,x,i)=>s+x*Math.abs(a[i][k]),0));b.extentY=b.extents[1];
}
function fitBox(dimensions,scale=1){
 if(!Array.isArray(dimensions)||dimensions.length!==3||!dimensions.every(v=>Number.isFinite(v)&&v>=0)||!Number.isFinite(scale)||scale<=0||!dimensions.some(v=>v>0))throw Error("形状寸法が不正です。");
 const out=dimensions.map(v=>Math.max(1,v*scale/2));if(out.some(v=>v>10000))throw Error("コライダーのサイズ上限を超えています。");return out;
}
function supportRadius(b,n){return b.r+b.core.reduce((s,x,i)=>s+x*Math.abs(dot(b.axes[i],n)),0);}
function sat(a,b,axes){
 const d=minus(b.p,a.p);let best=null;
 for(const axis of axes){const l=norm(axis);if(l<1e-9)continue;const n=axis.map(x=>x/l),v=dot(d,n),depth=supportRadius(a,n)+supportRadius(b,n)-Math.abs(v);if(depth<=0)return null;if(!best||depth<best.depth)best={n:v<0?n.map(x=>-x):n,depth};}
 return best;
}
function isBox(b){return b.r===0;}
function endpoints(b){return [addScaled(b.p,b.axes[1],-b.core[1]),addScaled(b.p,b.axes[1],b.core[1])];}
function closestSegments(a,b,c,d){
 const u=minus(b,a),v=minus(d,c),w=minus(a,c),uu=dot(u,u),vv=dot(v,v),uv=dot(u,v),uw=dot(u,w),vw=dot(v,w);let s=0,t=0;
 if(uu<1e-16&&vv<1e-16)return [a,c];
 if(uu<1e-16)t=clamp(vw/vv,0,1);
 else if(vv<1e-16)s=clamp(-uw/uu,0,1);
 else {const den=uu*vv-uv*uv;s=den>1e-12*uu*vv?clamp((uv*vw-uw*vv)/den,0,1):0;t=(uv*s+vw)/vv;if(t<0){t=0;s=clamp(-uw/uu,0,1);}else if(t>1){t=1;s=clamp((uv-uw)/uu,0,1);}}
 return [addScaled(a,u,s),addScaled(c,v,t)];
}
// Exact segment/box distance via piecewise quadratic minimization in box coordinates.
function segmentBox(a,b,box){
 const local=p=>box.axes.map(n=>dot(minus(p,box.p),n)),s=local(a),d=minus(local(b),s),e=box.core,knots=[0,1];
 for(let k=0;k<3;k++)if(Math.abs(d[k])>1e-12)for(const sign of [-1,1]){const t=(sign*e[k]-s[k])/d[k];if(t>0&&t<1)knots.push(t);}
 knots.sort((a,b)=>a-b);let best=null;
 function consider(t){const p=addScaled(s,d,t),q=p.map((v,k)=>clamp(v,-e[k],e[k])),delta=minus(q,p),dist=dot(delta,delta);if(!best||dist<best.dist)best={delta,dist};}
 for(let i=1;i<knots.length;i++){const lo=knots[i-1],hi=knots[i],mid=(lo+hi)/2;let aa=0,bb=0;
  for(let k=0;k<3;k++){const v=s[k]+d[k]*mid;if(Math.abs(v)>e[k]){aa+=d[k]*d[k];bb+=d[k]*(s[k]-Math.sign(v)*e[k]);}}
  consider(lo);consider(hi);if(aa>0)consider(clamp(-bb/aa,lo,hi));
 }
 return {dist:Math.sqrt(best.dist),delta:box.axes.reduce((v,n,i)=>addScaled(v,n,best.delta[i]),[0,0,0])};
}
function orientedContact(a,b){
 const d=minus(b.p,a.p);
 if(a.extents.some((v,i)=>Math.abs(d[i])>=v+b.extents[i]))return null;
 if(isBox(a)&&isBox(b))return sat(a,b,[...a.axes,...b.axes,...a.axes.flatMap(x=>b.axes.map(y=>cross(x,y)))]);
 if(isBox(a)||isBox(b)){
  const box=isBox(a)?a:b,round=isBox(a)?b:a,flip=box===a;
  const [s,t]=endpoints(round),hit=segmentBox(s,t,box);if(hit.dist>=round.r)return null;
  if(hit.dist>1e-9)return {n:hit.delta.map(x=>x/hit.dist*(flip?-1:1)),depth:round.r-hit.dist};
  return sat(a,b,[...box.axes,...box.axes.map(x=>cross(x,round.axes[1]))]);
 }
 const [s,t]=endpoints(a),[u,v]=endpoints(b),[pa,pb]=closestSegments(s,t,u,v),delta=minus(pb,pa),len=norm(delta),r=a.r+b.r;
 if(len>=r)return null;
 if(len>1e-9)return {n:delta.map(x=>x/len),depth:r-len};
 let n=cross(a.axes[1],b.axes[1]);if(norm(n)<1e-9){const axis=a.core[1]>0?a.axes[1]:b.axes[1];n=cross(axis,Math.abs(axis[0])<.9?[1,0,0]:[0,1,0]);}return {n:n.map(v=>v/norm(n)),depth:r};
}

function shapeContact(a,b){
 if(a.rotations||b.rotations)return orientedContact(a,b);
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
  seen.add(b.id);const inv=b.mass===0?0:1/b.mass,shape=collider(b);
  const rotations=b.rotations??null;if(rotations!==null&&(!Array.isArray(rotations)||rotations.length<2||rotations.length>64||rotations.some(e=>!Array.isArray(e)||e.length!==3||e.some(x=>!Number.isFinite(x)||Math.abs(x)>1e12))))throw Error("衝突形状の回転が不正です。");
  const row={id:b.id,p:[...b.origin],v:inv?[...b.velocity]:[0,0,0],...shape,rotations,axes:identity,inv,samples:[]};rotationAt(row,0);
  if(inv&&b.origin[1]+row.extentY>floor+1e-7)throw Error("動く物体が床より下にあります。");return row;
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
   for(const b of rows)if(b.rotations)rotationAt(b,((sample-1)+(s+1)/steps)/(count-1));
   for(const b of dynamic){b.v[1]+=gravity*dt;for(let k=0;k<3;k++)b.p[k]+=b.v[k]*dt;}
   for(let iter=0;iter<6;iter++){for(const b of dynamic)floorContact(b);for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++)contact(rows[i],rows[j]);}
   for(const b of dynamic)floorContact(b);
  }
  for(const b of dynamic){if(b.p.some(x=>!Number.isFinite(x)||Math.abs(x)>1e12))throw Error("物理演算の座標範囲を超えました。");b.samples.push([...b.p]);}
 }
 return dynamic.map(b=>({id:b.id,animation:Object.fromEntries(["x","y","z"].map((k,i)=>[k,{easing:"linear",values:b.samples.map(p=>p[i])}]))}));
}
const api=Object.freeze({vertical,bake,bakeCollisions,fitBox});if(typeof module==="object"&&module.exports)module.exports=api;else root.TokiePhysics=api;
})(globalThis);
