/* V4: outline-constrained medial-ball sweep. The disks are guides, never
 * independent rendered spheres. A continuous implicit height field blends
 * overlapping rounded profiles; the original polygon owns the silhouette. */
(function(root){
"use strict";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function distanceInfo(segments,p){
 let best=Infinity,dx=0,dy=0;
 for(const e of segments){
  const x=p.x-e.x,y=p.y-e.y,t=clamp((x*e.dx+y*e.dy)*e.inv,0,1),u=x-t*e.dx,v=y-t*e.dy,d=u*u+v*v;
  if(d<best){best=d;dx=u;dy=v;}
 }
 const d=Math.sqrt(best);
 return {d,dx:d>1e-10?dx/d:0,dy:d>1e-10?dy/d:0};
}
function build(centers,segments,requested,extra){
 if(!centers?.length||!segments.length||centers.length>8192||centers.length*segments.length>9000000)return null;
 const balls=[];
 for(const p of [...centers,extra].filter(Boolean)){
  const {d:r}=distanceInfo(segments,p);
  if(r<.025||!Number.isFinite(r))continue;
  const w=Math.min(r,requested);
  if(w>0)balls.push({x:p.x,y:p.y,r,w,core:r-w});
 }
 if(!balls.length)return null;
 // Bound index work and use exact circle supports, so no cross-hole blend.
 let maxRadius=0;for(const b of balls)maxRadius=Math.max(maxRadius,b.r);
 const cell=Math.max(.5,maxRadius/2),bins=new Map(),key=(x,y)=>x+":"+y;
 let inserted=0;
 for(const b of balls){
  for(let y=Math.floor((b.y-b.r)/cell);y<=Math.floor((b.y+b.r)/cell);y++)
   for(let x=Math.floor((b.x-b.r)/cell);x<=Math.floor((b.x+b.r)/cell);x++){
    if(++inserted>250000)return null;
    const k=key(x,y);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(b);
   }
 }
 function evaluate(p,info){
  const nearby=bins.get(key(Math.floor(p.x/cell),Math.floor(p.y/cell)))||[];
  let max=0;const values=[];
  for(const b of nearby){
   const dx=p.x-b.x,dy=p.y-b.y,rho=Math.hypot(dx,dy);
   if(rho>=b.r)continue;
   const u=clamp((rho-b.core)/b.w,0,1),q=1-u*u;
   const k=rho>1e-10?-2*u/(b.w*rho):0;
   values.push({q,dx:k*dx,dy:k*dy});max=Math.max(max,q);
  }
  // Weighted smooth maximum: sum(q^7)/sum(q^6), evaluated with
  // scaled weights for numeric stability. Analytic quotient gradient.
  let q=0,gx=0,gy=0;
  if(max>0){
   let den=0,num=0,dxDen=0,dyDen=0,dxNum=0,dyNum=0;
   for(const v of values){
    const k=v.q/max,a=k**6,b=k**5;
    den+=a;num+=a*v.q;
    dxDen+=6*b*v.dx/max;dyDen+=6*b*v.dy/max;
    dxNum+=7*a*v.dx;dyNum+=7*a*v.dy;
   }
   q=num/den;gx=(dxNum-q*dxDen)/den;gy=(dyNum-q*dyDen)/den;
  }
  // A low continuous boundary-distance floor covers unsampled corners
  // and tiny strokes. The disk field dominates where its support exists.
  const {d,dx,dy}=info||distanceInfo(segments,p),t=clamp(d/requested,0,1);
  const floor=.18*t*(2-t),df=t<1?.36*(1-t)/requested:0;
  return {q:clamp(q+(1-q)*floor,0,1),dx:gx*(1-floor)+(1-q)*df*dx,dy:gy*(1-floor)+(1-q)*df*dy};
 }
 return {balls,evaluate};
}
function sampleMesh(points,triangles,rim,rimPoints,segments,centers,requested,distances){
 let far=0;for(let i=1;i<distances.length;i++)if(distances[i]>distances[far])far=i;
 const guide=build(centers,segments,requested,points[far]);if(!guide)return null;
 // Bound the total evaluations; the caller can fall back to V3.
 if(points.length*guide.balls.length>16000000)return null;
 const values=points.map((p,i)=>rimPoints.has(i)?{q:0,dx:0,dy:0}:guide.evaluate(p));
 let peak=0;for(const v of values)peak=Math.max(peak,v.q);
 if(peak<.01||!values.every(v=>[v.q,v.dx,v.dy].every(Number.isFinite)))return null;
 const rimNormals=new Map();
 for(const {a,b} of rim){
  const p=points[a],q=points[b],dx=q.y-p.y,dy=p.x-q.x;
  for(const i of [a,b]){const n=rimNormals.get(i)||[0,0];n[0]+=dx;n[1]+=dy;rimNormals.set(i,n);}
 }
 return {values,peak,rimNormals,ballCount:guide.balls.length};
}
function surface(plan,z,thickness){
 const heights=[],normals=[],flat=[];
 for(let i=0;i<plan.values.length;i++){
  const v=plan.values[i],q=clamp(v.q/plan.peak,0,1),rim=plan.rimNormals.get(i);
  if(rim){
   const l=Math.hypot(...rim);heights.push(z-thickness);normals.push(l>1e-10?[rim[0]/l,rim[1]/l,0]:[0,0,1]);flat.push(false);continue;
  }
  const isFlat=q>=1-1e-8,angle=Math.PI/2*Math.sqrt(q);
  // A zero slope at the cap and vertical tangent at the rim.
  heights.push(isFlat?z:z-thickness+thickness*Math.sin(angle));flat.push(isFlat);
  const derivative=isFlat?0:thickness*Math.PI/4*Math.cos(angle)/(Math.sqrt(Math.max(1e-10,q))*plan.peak);
  const nx=-v.dx*derivative,ny=-v.dy*derivative,l=Math.hypot(nx,ny,1);
  normals.push([nx/l,ny/l,1/l]);
 }
 return {heights,normals,flat};
}
const api=Object.freeze({build,sampleMesh,surface,distanceInfo});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DSpheres=api;
})(globalThis);
