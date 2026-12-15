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
// Constant horizontal wind acceleration in project pixels/s². Zero preserves legacy motion.
function windValid(x,z){return [x,z].every(v=>Number.isFinite(v)&&Math.abs(v)<=2000);}
function bake({duration,count,origin,vx=0,vy=0,vz=0,gravity=980,floor=300,bounce=.45,drag=0,spin=0,rotation=0,windX=0,windZ=0}){
 if(!windValid(windX,windZ))throw Error("風の加速度は各軸±2000 px/s²以内です。");
 if(!Array.isArray(origin)||origin.length!==3||![...origin,duration,count,vx,vy,vz,gravity,floor,bounce,drag,spin,rotation].every(Number.isFinite)||duration<=0||!Number.isInteger(count)||count<2||count>64||gravity<0||floor<0||bounce<0||bounce>1||drag<0)throw Error("物理ベイクの設定が不正です。");
 const rows=Array.from({length:count},(_,i)=>{
  const t=duration*i/(count-1),travel=drag===0?t:-Math.expm1(-drag*t)/drag;
  const q=drag*t,windTravel=windX===0&&windZ===0?0:drag===0?t*t/2:q<.001?t*t*(.5-q/6+q*q/24-q*q*q/120):(t-travel)/drag;
  return [origin[0]+vx*travel+windX*windTravel,origin[1]+vertical(t,vy,gravity,floor,bounce),origin[2]+vz*travel+windZ*windTravel,rotation+spin*t];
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


const MAX_MESH_TRIANGLES=12000,MAX_MESH_WORK=6000000;
function triangleTree(ts){
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const t of ts)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],t.lo[k]);hi[k]=Math.max(hi[k],t.hi[k]);}
 if(ts.length<=8)return {lo,hi,ts};
 const spans=hi.map((x,k)=>x-lo[k]),axis=spans.indexOf(Math.max(...spans));ts.sort((a,b)=>a.center[axis]-b.center[axis]||a.id-b.id);
 const mid=ts.length>>1;return {lo,hi,left:triangleTree(ts.slice(0,mid)),right:triangleTree(ts.slice(mid))};
}
function makeMesh(b,budget){
 if(!Array.isArray(b.triangles)||!b.triangles.length||b.triangles.length>MAX_MESH_TRIANGLES)throw Error("実メッシュは1〜12000三角形専用です。");
 const e=b.meshRotation??[0,0,0];if(!Array.isArray(e)||e.length!==3||e.some(v=>!Number.isFinite(v)||Math.abs(v)>1e12)||b.rotations!=null)throw Error("実メッシュの回転は固定してください。");
 const axes=rotationAxes(e),ts=[];
 for(const [id,t] of b.triangles.entries()){
  if(!Array.isArray(t)||t.length!==9||t.some(v=>!Number.isFinite(v)||Math.abs(v)>1000000))throw Error("実メッシュの頂点が不正です。");
  const points=[];for(let i=0;i<9;i+=3){const v=t.slice(i,i+3);points.push(axes.reduce((a,n,k)=>addScaled(a,n,v[k]),[0,0,0]));}
  const [a,c,d]=points,edges=[minus(c,a),minus(d,c),minus(a,d)],n=cross(edges[0],minus(d,a)),l=norm(n);if(l<1e-9)continue;
  const lo=[0,1,2].map(k=>Math.min(...points.map(v=>v[k]))),hi=[0,1,2].map(k=>Math.max(...points.map(v=>v[k])));
  ts.push({id,points,edges,n:n.map(v=>v/l),lo,hi,center:lo.map((x,k)=>(x+hi[k])/2)});
 }
 if(!ts.length)throw Error("有効な三角形がありません。");
 const root=triangleTree(ts),inv=b.mass===0?0:1/b.mass;
 const spans=root.hi.map((v,k)=>v-root.lo[k]),positive=spans.filter(v=>v>1e-6),min=Math.max(1,Math.min(100,...positive)/2);
 return {mesh:root,budget,p:[...b.origin],id:b.id,inv,v:inv?[...b.velocity]:[0,0,0],samples:[],extentY:root.hi[1],min};
}
// Closest point on triangle (Voronoi regions). Inputs are relative to mesh origin.
function closestTriangle(p,t){
 const [a,b,c]=t.points,ab=minus(b,a),ac=minus(c,a),ap=minus(p,a),d1=dot(ab,ap),d2=dot(ac,ap);
 if(d1<=0&&d2<=0)return a;const bp=minus(p,b),d3=dot(ab,bp),d4=dot(ac,bp);if(d3>=0&&d4<=d3)return b;
 const vc=d1*d4-d3*d2;if(vc<=0&&d1>=0&&d3<=0)return addScaled(a,ab,d1/(d1-d3));
 const cp=minus(p,c),d5=dot(ab,cp),d6=dot(ac,cp);if(d6>=0&&d5<=d6)return c;
 const vb=d5*d2-d1*d6;if(vb<=0&&d2>=0&&d6<=0)return addScaled(a,ac,d2/(d2-d6));
 const va=d3*d6-d5*d4;if(va<=0&&d4-d3>=0&&d5-d6>=0)return addScaled(b,minus(c,b),(d4-d3)/((d4-d3)+(d5-d6)));
 const inv=1/(va+vb+vc);return addScaled(addScaled(a,ab,vb*inv),ac,vc*inv);
}
function closestSegmentTriangle(s,u,t){
 const d=minus(u,s),den=dot(d,t.n),a=t.points[0];let best=null;
 function consider(p,q){const delta=minus(q,p),dist=dot(delta,delta);if(!best||dist<best.dist)best={delta,dist};}
 if(Math.abs(den)>1e-12){const k=dot(minus(a,s),t.n)/den;if(k>=0&&k<=1){const p=addScaled(s,d,k),q=closestTriangle(p,t);if(norm(minus(q,p))<1e-7)return {delta:[0,0,0],dist:0};}}
 consider(s,closestTriangle(s,t));consider(u,closestTriangle(u,t));
 if(norm(d)>1e-9)for(let i=0;i<3;i++){const [p,q]=closestSegments(s,u,t.points[i],t.points[(i+1)%3]);consider(p,q);}
 return best;
}
function triangleProxyContact(b,t,center,relativeVelocity=b.v){
 if(b.r===0){
  // Triangle/OBB separating axes, with directional exit distances even for zero-thickness triangles.
  const axes=[...b.axes,t.n,...b.axes.flatMap(a=>t.edges.map(e=>cross(a,e)))];let best=null;
  for(const axis of axes){const l=norm(axis);if(l<1e-9)continue;const n=axis.map(v=>v/l),r=supportRadius(b,n),proj=t.points.map(p=>dot(minus(p,center),n)),left=r-Math.min(...proj),right=Math.max(...proj)+r;
   if(left<=0||right<=0)return null;
   const depth=Math.min(left,right),dir=left<=right?n:n.map(v=>-v);if(!best||depth<best.depth)best={n:dir,depth};
  }return best;
 }
 const a=addScaled(center,b.axes[1],-b.core[1]),c=addScaled(center,b.axes[1],b.core[1]),hit=closestSegmentTriangle(a,c,t),len=Math.sqrt(hit.dist);
 if(len>=b.r)return null;if(len>1e-9)return {n:hit.delta.map(v=>v/len),depth:b.r-len};
 const side=dot(minus(center,t.points[0]),t.n),sign=side>0?-1:side<0?1:dot(relativeVelocity,t.n)>=0?1:-1;
 // Segment crosses the surface: use the plane exit distance, not just the radius.
 const depth=b.r+b.core[1]*Math.abs(dot(b.axes[1],t.n))-Math.abs(side);
 return {n:t.n.map(v=>v*sign),depth:Math.max(b.r,depth)};
}
function meshContact(b,m){
 const center=minus(b.p,m.p),lo=center.map((v,k)=>v-b.extents[k]),hi=center.map((v,k)=>v+b.extents[k]);let best=null;
 const intersects=(a,c)=>!a.some((x,k)=>x>hi[k]||c[k]<lo[k]);
 function spend(){if(--m.budget.left<0)throw Error("実メッシュ衝突の演算上限を超えました。三角形数・時間・物体数を減らしてください。");}
 function visit(node){spend();if(!intersects(node.lo,node.hi))return;if(node.ts){for(const t of node.ts){spend();if(!intersects(t.lo,t.hi))continue;const hit=triangleProxyContact(b,t,center,minus(b.v,m.v));if(hit&&(!best||hit.depth>best.depth||hit.depth===best.depth&&t.id<best.id))best={...hit,id:t.id};}}else{visit(node.left);visit(node.right);}}
 visit(m.mesh);return best;
}


/* Translating triangle pairs: swept separating axes, including in-plane axes
   for coplanar triangles. Mesh orientations and local BVHs remain fixed. */
function trianglePair(a,b,offset0,offset1,swept){
 const delta=minus(offset1,offset0);
 const axes=[a.n,b.n,...a.edges.flatMap(e=>b.edges.map(f=>cross(e,f))),...a.edges.map(e=>cross(a.n,e)),...b.edges.map(e=>cross(b.n,e))];
 let enter=-Infinity,exit=Infinity,normal=null,minDepth=Infinity,minNormal=null;
 for(const axis of axes){
  const length=norm(axis);if(length<1e-9)continue;const n=axis.map(v=>v/length);
  const pa=a.points.map(v=>dot(v,n)),pb=b.points.map(v=>dot(v,n)),al=Math.min(...pa),ah=Math.max(...pa),bl=Math.min(...pb)+dot(offset0,n),bh=Math.max(...pb)+dot(offset0,n);
  const speed=dot(delta,n),left=ah-bl,right=bh-al;
  if(!swept){
   if(left< -1e-8||right< -1e-8)return null;
   const depth=Math.max(0,Math.min(left,right));if(depth<minDepth){minDepth=depth;minNormal=left<=right?n:n.map(v=>-v);}continue;
  }
  if(Math.abs(speed)<1e-12){if(left< -1e-8||right< -1e-8)return null;continue;}
  const t0=(al-bh)/speed,t1=(ah-bl)/speed,lo=Math.min(t0,t1),hi=Math.max(t0,t1);
  if(lo>enter){enter=lo;normal=speed<0?n:n.map(v=>-v);}
  exit=Math.min(exit,hi);if(enter>exit+1e-10)return null;
 }
 if(!swept)return minNormal?{n:minNormal,depth:minDepth}:null;
 if(!normal||enter< -1e-9||enter>1+1e-9||exit< -1e-9)return null;
 const time=clamp(enter,0,1),depth=Math.max(0,-dot(delta,normal)*(1-time));
 return {n:normal,depth,time};
}
function meshPairContact(a,b,swept=false){
 const end=minus(b.p,a.p),start=swept&&a.prev&&b.prev?minus(b.prev,a.prev):end;
 if(swept&&norm(minus(end,start))<1e-10)return null;
 const shiftLo=end.map((v,k)=>Math.min(v,start[k])),shiftHi=end.map((v,k)=>Math.max(v,start[k]));
 let best=null;
 function spend(){if(--a.budget.left<0)throw Error("実メッシュ衝突の演算上限を超えました。三角形数・時間・物体数を減らしてください。");}
 function overlaps(x,y){return !x.lo.some((v,k)=>v>y.hi[k]+shiftHi[k]+1e-8||x.hi[k]<y.lo[k]+shiftLo[k]-1e-8);}
 function visit(x,y){
  spend();if(!overlaps(x,y))return;
  if(x.ts&&y.ts){for(const ta of x.ts)for(const tb of y.ts){spend();if(!overlaps(ta,tb))continue;const hit=trianglePair(ta,tb,start,end,swept);if(!hit)continue;
   if(!best||(swept?(hit.time<best.time-1e-9||Math.abs(hit.time-best.time)<=1e-9&&hit.depth>best.depth):hit.depth>best.depth))best=hit;
  }return;}
  if(x.ts){visit(x,y.left);visit(x,y.right);}else if(y.ts){visit(x.left,y);visit(x.right,y);}else{visit(x.left,y.left);visit(x.left,y.right);visit(x.right,y.left);visit(x.right,y.right);}
 }
 visit(a.mesh,b.mesh);return best;
}

function shapeContact(a,b,swept=false){
 if(a.mesh||b.mesh){if(a.mesh&&b.mesh)return meshPairContact(a,b,swept);const hit=a.mesh?meshContact(b,a):meshContact(a,b);return hit&&a.mesh?{...hit,n:hit.n.map(v=>-v)}:hit;}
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

function bakeCollisions({duration,count,gravity=980,floor=540,bounce=.45,friction=.25,bodies,windX=0,windZ=0}){
 if(!windValid(windX,windZ))throw Error("風の加速度は各軸±2000 px/s²以内です。");
 if(![duration,count,gravity,floor,bounce,friction].every(Number.isFinite)||duration<=0||duration>20||!Number.isInteger(count)||count<2||count>64||gravity<0||gravity>100000||Math.abs(floor)>1e12||bounce<0||bounce>1||friction<0||friction>1||!Array.isArray(bodies)||bodies.length<2||bodies.length>24)throw Error("衝突ベイクの設定が不正です（2〜24体・20秒以内）。");
 const seen=new Set(),budget={left:MAX_MESH_WORK};let triangles=0;const rows=bodies.map(b=>{
  if(!b||!Number.isSafeInteger(b.id)||seen.has(b.id)||!Array.isArray(b.origin)||b.origin.length!==3||!Array.isArray(b.velocity)||b.velocity.length!==3||![...b.origin,...b.velocity,b.mass].every(Number.isFinite)||b.origin.some(x=>Math.abs(x)>1e12)||b.velocity.some(x=>Math.abs(x)>100000)||b.mass<0||b.mass>10000||b.mass>0&&b.mass<.01)throw Error("衝突物体の設定が不正です。");
  seen.add(b.id);if(b.shape==="mesh"){triangles+=b.triangles?.length||0;if(triangles>MAX_MESH_TRIANGLES)throw Error("全実メッシュの合計は12000三角形までです。");const row=makeMesh(b,budget);if(row.inv&&row.p[1]+row.extentY>floor+1e-7)throw Error("動く実メッシュが床より下にあります。");return row;}const inv=b.mass===0?0:1/b.mass,shape=collider(b);
  const rotations=b.rotations??null;if(rotations!==null&&(!Array.isArray(rotations)||rotations.length<2||rotations.length>64||rotations.some(e=>!Array.isArray(e)||e.length!==3||e.some(x=>!Number.isFinite(x)||Math.abs(x)>1e12))))throw Error("衝突形状の回転が不正です。");
  const row={id:b.id,p:[...b.origin],v:inv?[...b.velocity]:[0,0,0],...shape,rotations,axes:identity,inv,samples:[]};rotationAt(row,0);
  if(inv&&b.origin[1]+row.extentY>floor+1e-7)throw Error("動く物体が床より下にあります。");return row;
 }).sort((a,b)=>a.id-b.id);
 const dynamic=rows.filter(b=>b.inv);if(!dynamic.length)throw Error("動く物体を1体以上指定してください。");
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){const a=rows[i],b=rows[j];if(a.inv||b.inv){const hit=shapeContact(a,b);if(hit&&(hit.depth>1e-7||a.mesh&&b.mesh))throw Error("初期位置で物体が重なっているか実メッシュ面が接触しています。位置・寸法を調整してください。");}}
 const speed=Math.max(...dynamic.map(b=>Math.hypot(...b.v)+Math.sqrt(2*gravity*Math.max(0,floor-b.extentY-b.p[1]))+gravity/120+Math.hypot(windX,windZ)*duration));
 const minRadius=Math.min(...rows.filter(b=>!b.mesh||b.inv).map(b=>b.min)),hz=Math.max(120,Math.ceil(4*speed/minRadius));
 if(hz>480)throw Error("速度に対して衝突半径が小さすぎます。半径・重力・初速・風を調整してください。");
 const interval=duration/(count-1),steps=Math.ceil(interval*hz),dt=interval/steps;
 function floorContact(b){
  if(!b.inv||b.p[1]+b.extentY<floor)return;
  b.p[1]=floor-b.extentY;
  if(b.v[1]<=0)return;
  const impact=b.v[1],e=impact<Math.max(2,gravity*dt*2)?0:bounce;
  b.v[1]=-impact*e;
  const tang=Math.hypot(b.v[0],b.v[2]),factor=tang?Math.max(0,1-friction*(1+e)*impact/tang):0;b.v[0]*=factor;b.v[2]*=factor;
 }
 function contact(a,b,swept=false){
  const sum=a.inv+b.inv;if(!sum)return;
  const hit=shapeContact(a,b,swept);if(!hit)return;
  if(a.mesh&&b.mesh&&hit.depth<=1e-9&&!swept)return;
  const {n}=hit;
  if(swept&&dot(minus(b.v,a.v),n)>=0)return;
  // A tiny separation avoids treating the separating side of the same
  // zero-thickness surface as a new impact on the next step.
  const depth=hit.depth+(swept?1e-5:0);
  for(let k=0;k<3;k++){a.p[k]-=n[k]*depth*a.inv/sum;b.p[k]+=n[k]*depth*b.inv/sum;}
  const rel=b.v.map((x,k)=>x-a.v[k]),vn=rel.reduce((s,x,k)=>s+x*n[k],0);if(vn>=0)return;
  const e=-vn<Math.max(2,gravity*dt*2)?0:bounce,j=-(1+e)*vn/sum;
  const tangent=rel.map((x,k)=>x-vn*n[k]),tl=Math.hypot(...tangent),jt=tl?Math.min(tl/sum,friction*j):0;
  for(let k=0;k<3;k++){const impulse=j*n[k]-(tl?jt*tangent[k]/tl:0);a.v[k]-=impulse*a.inv;b.v[k]+=impulse*b.inv;}
 }
 for(let sample=0;sample<count;sample++){
  if(sample)for(let s=0;s<steps;s++){
   for(const b of rows)if(b.rotations)rotationAt(b,((sample-1)+(s+1)/steps)/(count-1));
   for(const b of rows)if(b.mesh)b.prev=[...b.p];
   for(const b of dynamic){b.v[0]+=windX*dt;b.v[1]+=gravity*dt;b.v[2]+=windZ*dt;for(let k=0;k<3;k++)b.p[k]+=b.v[k]*dt;}
   for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++)if(rows[i].mesh&&rows[j].mesh)contact(rows[i],rows[j],true);
   for(let iter=0;iter<6;iter++){for(const b of dynamic)floorContact(b);for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++)contact(rows[i],rows[j]);}
   for(const b of dynamic)floorContact(b);
  }
  for(const b of dynamic){if(b.p.some(x=>!Number.isFinite(x)||Math.abs(x)>1e12))throw Error("物理演算の座標範囲を超えました。");b.samples.push([...b.p]);}
 }
 return dynamic.map(b=>({id:b.id,animation:Object.fromEntries(["x","y","z"].map((k,i)=>[k,{easing:"linear",values:b.samples.map(p=>p[i])}]))}));
}

/* Local fragment sphere contacts. Freshly cut pieces may have overlapping
   proxy spheres; enable these pairs only after first separation. */

/* One explicitly captured, fixed local-space box. All fields are scalar
   so existing effect validation and persistence can retain them. */
function fragmentObstacle(p,offset=[0,0,0]){
 if(p.obstacleEnabled!==1)return null;
 const center=[p.obstacleX,p.obstacleY,p.obstacleZ].map((v,i)=>v+offset[i]),halfExtents=[p.obstacleHX,p.obstacleHY,p.obstacleHZ];
 if(!center.every(v=>Number.isFinite(v)&&Math.abs(v)<=2000000)||!halfExtents.every(v=>Number.isFinite(v)&&v>=.01&&v<=100000))throw Error("破片障害物の寸法が不正です。");
 return {center,halfExtents};
}
function captureFragmentObstacle(source,target,halfExtents){
 if(!source||!Array.isArray(source.origin)||source.origin.length!==3||!source.origin.every(Number.isFinite)||!Array.isArray(target)||target.length!==3||!target.every(Number.isFinite)||!Number.isFinite(source.scale)||source.scale<=0||!Array.isArray(halfExtents)||halfExtents.length!==3||!halfExtents.every(v=>Number.isFinite(v)&&v>0))throw Error("障害物の座標・サイズが不正です。");
 // Project legacy Y-down to fragment-local Y-up, with unrotated source.
 const c=target.map((v,i)=>(v-source.origin[i])/source.scale*(i===1?-1:1)),d=halfExtents.map(v=>Math.max(.01,v/source.scale));
 if(c.some(v=>Math.abs(v)>1000000)||d.some(v=>v>100000))throw Error("障害物の局所座標が範囲外です。");
 return {obstacleEnabled:1,obstacleX:c[0],obstacleY:c[1],obstacleZ:c[2],obstacleHX:d[0],obstacleHY:d[1],obstacleHZ:d[2]};
}
function fragmentBoxContact(b,o,planar){
 const dims=planar?2:3,d=minus(b.p,o.center),half=o.halfExtents;
 if(planar&&Math.abs(d[2])>half[2])return null;
 const delta=[0,0,0];for(let k=0;k<dims;k++)delta[k]=clamp(d[k],-half[k],half[k])-d[k];
 const len=norm(delta);if(len>=b.r)return null;
 if(len>1e-9)return {n:delta.map(v=>v/len),depth:b.r-len};
 let axis=0,dist=half[0]-Math.abs(d[0]);
 for(let k=1;k<dims;k++){const x=half[k]-Math.abs(d[k]);if(x<dist){dist=x;axis=k;}}
 const n=[0,0,0];n[axis]=d[axis]<0?1:d[axis]>0?-1:b.v[axis]>=0?1:-1;
 return {n,depth:b.r+dist};
}

function bakeFragments({duration,gravity=300,bounce=.35,friction=.2,floorBounce=-1,floorDistance=300,bodies,obstacle=null,planar=false}){
 if(![duration,gravity,bounce,friction,floorBounce,floorDistance].every(Number.isFinite)||duration<=0||duration>30||Math.abs(gravity)>2000||bounce<0||bounce>1||friction<0||friction>1||floorBounce< -1||floorBounce>1||floorDistance<0||floorDistance>100000||!Array.isArray(bodies)||bodies.length<2||bodies.length>125)throw Error("破片物理の設定が不正です。");
 const rows=bodies.map((b,id)=>{
  if(!b||!Array.isArray(b.center)||b.center.length!==3||!Array.isArray(b.velocity)||b.velocity.length!==3||![...b.center,...b.velocity,b.radius].every(Number.isFinite)||b.radius<=0||b.radius>1000000||b.center.some(x=>Math.abs(x)>1000000)||b.velocity.some(x=>Math.abs(x)>1000000))throw Error("破片の座標・半径が不正です。");
  return {id,p:[...b.center],origin:[...b.center],v:[...b.velocity],r:b.radius,inv:1/Math.max(.001,b.radius**3),floor:b.center[1]-floorDistance};
 });
 if(obstacle&&(!Array.isArray(obstacle.center)||obstacle.center.length!==3||!obstacle.center.every(v=>Number.isFinite(v)&&Math.abs(v)<=2000000)||!Array.isArray(obstacle.halfExtents)||obstacle.halfExtents.length!==3||!obstacle.halfExtents.every(v=>Number.isFinite(v)&&v>=.01&&v<=100000)))throw Error("破片障害物の設定が不正です。");
 if(planar&&rows.some(b=>b.p[2]!==0||b.v[2]!==0))throw Error("2D破片のZ座標・初速は0専用です。");
 const obstacleBlocked=rows.map(b=>!!obstacle&&!!fragmentBoxContact(b,obstacle,planar));
 const n=rows.length,blocked=new Uint8Array(n*n),pending=[];
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(norm(minus(rows[i].p,rows[j].p))<rows[i].r+rows[j].r-1e-9){blocked[i*n+j]=1;pending.push([i,j]);}
 const sampleCount=Math.max(2,Math.ceil(duration*30)+1),interval=duration/(sampleCount-1),steps=Math.ceil(interval*120),dt=interval/steps;
 const data=new Float64Array(sampleCount*n*3),order=[...rows];
 function ground(b){
  if(floorBounce<0||gravity<0||b.p[1]>=b.floor)return;
  b.p[1]=b.floor;if(b.v[1]>=0)return;
  const speed=-b.v[1],e=speed<Math.max(1,gravity*dt*2)?0:floorBounce;b.v[1]=speed*e;
  const tangent=Math.hypot(b.v[0],b.v[2]),factor=tangent?Math.max(0,1-friction*(1+e)*speed/tangent):0;b.v[0]*=factor;b.v[2]*=factor;
 }
 function contacts(){
  // Snapshot interval endpoints to avoid invalidating sweep order during correction.
  const ranges=order.map(b=>({b,lo:b.p[0]-b.r,hi:b.p[0]+b.r})).sort((a,b)=>a.lo-b.lo||a.b.id-b.b.id);
  for(let i=0;i<n;i++){
   const a=ranges[i].b;
   for(let j=i+1;j<n;j++){
    if(ranges[j].lo>=ranges[i].hi)break;const b=ranges[j].b;
    if(Math.abs(b.p[1]-a.p[1])>=a.r+b.r||Math.abs(b.p[2]-a.p[2])>=a.r+b.r)continue;
    const d=minus(b.p,a.p),l=norm(d),r=a.r+b.r,key=Math.min(a.id,b.id)*n+Math.max(a.id,b.id);
    if(blocked[key]||l>=r)continue;
    const normal=l>1e-9?d.map(x=>x/l):[a.id<b.id?1:-1,0,0],sum=a.inv+b.inv,depth=r-l;
    for(let k=0;k<3;k++){a.p[k]-=normal[k]*depth*a.inv/sum;b.p[k]+=normal[k]*depth*b.inv/sum;}
    const rel=minus(b.v,a.v),vn=dot(rel,normal);if(vn>=0)continue;
    const e=-vn<Math.max(1,Math.abs(gravity)*dt*2)?0:bounce,jn=-(1+e)*vn/sum,tan=addScaled(rel,normal,-vn),tl=norm(tan),jt=tl?Math.min(tl/sum,friction*jn):0;
    for(let k=0;k<3;k++){const impulse=jn*normal[k]-(tl?jt*tan[k]/tl:0);a.v[k]-=impulse*a.inv;b.v[k]+=impulse*b.inv;}
   }
  }
 }
 function obstacleContact(b){
  if(!obstacle)return;
  const hit=fragmentBoxContact(b,obstacle,planar);
  if(obstacleBlocked[b.id]){if(!hit)obstacleBlocked[b.id]=false;return;}
  if(!hit)return;
  const {n,depth}=hit;for(let k=0;k<3;k++)b.p[k]-=n[k]*(depth+1e-7);
  const vn=dot(b.v,n);if(vn<=0)return;
  const e=vn<Math.max(1,Math.abs(gravity)*dt*2)?0:bounce,tan=addScaled(b.v,n,-vn),tl=norm(tan),factor=tl?Math.max(0,1-friction*(1+e)*vn/tl):0;
  b.v=tan.map((v,k)=>v*factor-e*vn*n[k]);
 }
 for(let sample=0;sample<sampleCount;sample++){
  if(sample)for(let s=0;s<steps;s++){
   for(const b of rows){b.v[1]-=gravity*dt;for(let k=0;k<3;k++)b.p[k]+=b.v[k]*dt;ground(b);}
   for(let i=pending.length-1;i>=0;i--){const [a,b]=pending[i];if(norm(minus(rows[a].p,rows[b].p))>=rows[a].r+rows[b].r){blocked[a*n+b]=0;pending.splice(i,1);}}
   for(let i=0;i<3;i++){contacts();for(const b of rows){obstacleContact(b);ground(b);}}
  }
  for(const b of rows)for(let k=0;k<3;k++){const value=b.p[k]-b.origin[k];if(!Number.isFinite(value)||Math.abs(value)>1e9)throw Error("破片物理の座標範囲を超えました。");data[(sample*n+b.id)*3+k]=value;}
 }
 return {duration,count:n,sampleCount,data};
}
function sampleFragments(cache,time,index){
 if(!Number.isFinite(time)||!Number.isInteger(index)||index<0||index>=cache.count)throw Error("破片サンプルが不正です。");
 const u=clamp(time/cache.duration,0,1)*(cache.sampleCount-1),i=Math.min(cache.sampleCount-2,Math.floor(u)),f=u-i,a=(i*cache.count+index)*3,b=a+cache.count*3;
 return [0,1,2].map(k=>cache.data[a+k]+(cache.data[b+k]-cache.data[a+k])*f);
}

const api=Object.freeze({vertical,bake,bakeCollisions,fitBox,MAX_MESH_TRIANGLES,bakeFragments,sampleFragments,fragmentObstacle,captureFragmentObstacle});if(typeof module==="object"&&module.exports)module.exports=api;else root.TokiePhysics=api;
})(globalThis);
