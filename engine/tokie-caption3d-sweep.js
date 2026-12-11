/* V5: independent, outline-constrained section sweep.
 * An octagonal front/back control ring is represented by four points on each
 * side. Rounded profiles add samples; adjacent sections connect as quad
 * strips where possible, with conforming zipper patches at split/merge rows.
 * Sweep direction is a region axis, not a true medial-graph tangent. */
(function(root){
"use strict";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const key=(a,b)=>a<b?a+":"+b:b+":"+a;
const areaOf=r=>r.reduce((s,p,i)=>{const q=r[(i+1)%r.length];return s+p.x*q.y-p.y*q.x;},0)/2;
function plan(rings,requested,segments=4,budget=8000){
 const all=rings.flat();if(all.length<3||all.length>1000)return null;
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const p of all){minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);}
 // Sweep along the longer axis of each connected region. Rotation preserves orientation.
 const rotate=maxX-minX>maxY-minY,local=p=>rotate?{x:-p.y,y:p.x}:{x:p.x,y:p.y},world=p=>rotate?{x:p.y,y:-p.x}:p;
 const rr=rings.map(r=>r.map(local)),vertices=rr.flat(),boundary=rr.flatMap(r=>r.map((a,i)=>({a,b:r[(i+1)%r.length]})));
 const levels=[...new Set(vertices.map(p=>p.y))].sort((a,b)=>a-b);
 if(levels.length<2||levels.length>1000)return null;
 const step=Math.max(.75,Math.min(3,requested/2)),bands=[],rows=new Map();
 const row=y=>{let v=rows.get(y);if(!v){v={y,xs:new Set(),ids:[]};rows.set(y,v);}return v;};
 // Snap x coordinates only to a sub-pixel tolerance to weld coincident events.
 const snap=x=>Math.round(x*1e7)/1e7;
 const put=(r,x)=>r.xs.add(snap(x));
 const at=(edge,y)=>edge.a.x+(edge.b.x-edge.a.x)*(y-edge.a.y)/(edge.b.y-edge.a.y);
 let strips=0;
 const slices=Math.max(2,Math.min(5,Math.round(segments)));
 for(let k=0;k+1<levels.length;k++){
  const y0=levels[k],y1=levels[k+1];if(y1-y0<1e-9)continue;
  const mid=(y0+y1)/2,active=boundary.filter(e=>(e.a.y>mid)!==(e.b.y>mid)).sort((a,b)=>at(a,mid)-at(b,mid));
  if(active.length%2)return null;
  const steps=Math.max(2,Math.ceil((y1-y0)/step));
  if(steps>1024)return null;
  for(let j=0;j<steps;j++){
   const a=row(j===0?y0:y0+(y1-y0)*j/steps),b=row(j+1===steps?y1:y0+(y1-y0)*(j+1)/steps);
   for(let i=0;i<active.length;i+=2){
    const l=active[i],r=active[i+1],a0=snap(at(l,a.y)),a1=snap(at(r,a.y)),b0=snap(at(l,b.y)),b1=snap(at(r,b.y));
    if(a1<a0-1e-7||b1<b0-1e-7)return null;
    if(a1-a0<1e-8&&b1-b0<1e-8)continue;
    const sample=(row,x0,x1)=>{
     put(row,x0);put(row,x1);const w=Math.min(requested,Math.max(0,(x1-x0)/2));
     // Front control ring: left rim, left cap shoulder, right cap shoulder, right rim.
     // Add rounded shoulder samples and interior cap spans.
     for(let n=1;n<=slices;n++){const t=1-Math.cos(n/slices*Math.PI/2);put(row,x0+w*t);put(row,x1-w*t);}
     const center=x1-x0-2*w,sub=Math.max(1,Math.min(12,Math.ceil(center/step)));
     for(let n=1;n<sub;n++)put(row,x0+w+center*n/sub);
     put(row,(x0+x1)/2);
    };
    sample(a,a0,a1);sample(b,b0,b1);
    bands.push({a,b,a0,a1,b0,b1});if(++strips>budget)return null;
   }
  }
 }
 // Preserve vertices on horizontal contour edges as well as split/merge events.
 for(const p of vertices)put(row(p.y),p.x);
 const points=[];
 for(const r of rows.values()){
  const xs=[...r.xs].sort((a,b)=>a-b);
  for(const x of xs){r.ids.push(points.length);points.push({x,y:r.y});}
  if(points.length>budget*2)return null;
 }
 const triangles=[];let quads=0,patches=0;
 function add(a,b,c){
  if(a===b||b===c||a===c)return;
  const ar=cross(points[a],points[b],points[c]);if(ar<=1e-12)return;
  triangles.push([a,b,c]);
 }
 const slice=(r,l,h)=>r.ids.filter(i=>points[i].x>=l-1e-8&&points[i].x<=h+1e-8);
 for(const {a,b,a0,a1,b0,b1} of bands){
  const lo=slice(a,a0,a1),hi=slice(b,b0,b1);
  if(!lo.length||!hi.length)return null;
  let i=0,j=0;
  const t=(ids,k,l,h)=>k+1>=ids.length?Infinity:(points[ids[k+1]].x-l)/Math.max(1e-9,h-l);
  while(i+1<lo.length||j+1<hi.length){
   const u=t(lo,i,a0,a1),v=t(hi,j,b0,b1);
   if(Number.isFinite(u)&&Number.isFinite(v)&&Math.abs(u-v)<1e-5){
    add(lo[i],lo[i+1],hi[j+1]);add(lo[i],hi[j+1],hi[j]);i++;j++;quads++;
   }else if(u<v){add(lo[i],lo[++i],hi[j]);patches++;}
   else{add(lo[i],hi[++j],hi[j-1]);patches++;}
   if(triangles.length>budget)return null;
  }
 }
 if(!triangles.length)return null;
 const edges=new Map();let area=0;
 for(const [a,b,c] of triangles){area+=cross(points[a],points[b],points[c])/2;
  for(const [u,v,w] of [[a,b,c],[b,c,a],[c,a,b]]){
   const k=key(u,v),e=edges.get(k);if(e){e.count++;if(e.a===u)return null;}else edges.set(k,{a:u,b:v,c:w,count:1});
  }
 }
 const expected=rings.reduce((s,r)=>s+areaOf(r),0);
 if(Math.abs(area-expected)>Math.max(1e-5,expected*1e-5)||[...edges.values()].some(e=>e.count>2))return null;
 const rim=[...edges.values()].filter(e=>e.count===1),rimIds=new Set(rim.flatMap(e=>[e.a,e.b]));
 const rimDegree=new Map();
 for(const e of rim)for(const i of [e.a,e.b])rimDegree.set(i,(rimDegree.get(i)||0)+1);
 if(!rim.length||[...rimDegree.values()].some(n=>n!==2))return null;
 const seg=boundary.map(({a,b})=>{const dx=b.x-a.x,dy=b.y-a.y;return {a,dx,dy,inv:1/(dx*dx+dy*dy||1)};});
 if(points.length*seg.length>6000000)return null;
 function distance(p){
  let best=Infinity;
  for(const e of seg){const x=p.x-e.a.x,y=p.y-e.a.y,t=clamp((x*e.dx+y*e.dy)*e.inv,0,1);best=Math.min(best,(x-t*e.dx)**2+(y-t*e.dy)**2);}
  return Math.sqrt(best);
 }
 // Reject internal cracks: every open planar edge must lie on the outline.
 if(rim.some(e=>distance({x:(points[e.a].x+points[e.b].x)/2,y:(points[e.a].y+points[e.b].y)/2})>2e-6))return null;
 const distances=points.map((p,i)=>rimIds.has(i)?0:distance(p));
 let reach=0;for(const d of distances)reach=Math.max(reach,d);
 const width=Math.min(requested,reach);if(width<.025)return null;
 // Fixed-width quarter-ellipse rounded profile. Sample a small finite
 // difference stencil in the continuous distance field, independent of faces.
 const gradient=points.map((p,i)=>{
  if(rimIds.has(i)||distances[i]>=width)return [0,0];
  const h=Math.max(.025,Math.min(.2,width*.08));
  const dx=(distance({x:p.x+h,y:p.y})-distance({x:p.x-h,y:p.y}))/(2*h);
  const dy=(distance({x:p.x,y:p.y+h})-distance({x:p.x,y:p.y-h}))/(2*h);
  return [dx,dy];
 });
 const normals=new Map();let perimeter=0;
 for(const e of rim){const a=points[e.a],b=points[e.b],dx=b.y-a.y,dy=a.x-b.x;perimeter+=Math.hypot(dx,dy);
  for(const i of [e.a,e.b]){const n=normals.get(i)||[0,0];n[0]+=dx;n[1]+=dy;normals.set(i,n);}
 }
 return {points:points.map(world),triangles,rim,rimIds,distances,gradient:gradient.map(n=>rotate?[n[1],-n[0]]:n),rimNormals:new Map([...normals].map(([i,n])=>[i,rotate?[n[1],-n[0]]:n])),width,area,perimeter,quads,patches,sections:rows.size};
}
function surface(p,z,thickness){
 const {points,triangles,rim,rimIds,distances,gradient,rimNormals,width}=p;
 const caps=[],walls=[],bevels=[],bevelNormals=[],heights=[],normals=[],flat=[];
 for(let i=0;i<points.length;i++){
  const t=clamp(distances[i]/width,0,1),f=Math.sqrt(t*(2-t)),rim=rimNormals.get(i);
  heights.push(z-thickness+thickness*f);flat.push(t>=1-1e-8);
  if(rim){const l=Math.hypot(...rim);normals.push(l>1e-10?[rim[0]/l,rim[1]/l,0]:[0,0,1]);continue;}
  const [dx,dy]=gradient[i],slope=thickness*(1-t)/(width*Math.max(1e-5,f)),nx=-dx*slope,ny=-dy*slope,l=Math.hypot(nx,ny,1);
  normals.push([nx/l,ny/l,1/l]);
 }
 // Junction-only, boundary-constrained relaxation. Ordinary stroke sections
 // and the rim are immutable. This is a rounded transition inspired by
 // arc miters, not Blender's native bevel algorithm.
 const patch=p.patchVertices;
 if(patch?.size){
  const adjacent=new Map(),addNeighbor=(a,b)=>{
   if(!patch.has(a))return;let list=adjacent.get(a);if(!list){list=new Set();adjacent.set(a,list);}list.add(b);
  };
  for(const [a,b,c] of triangles){addNeighbor(a,b);addNeighbor(a,c);addNeighbor(b,a);addNeighbor(b,c);addNeighbor(c,a);addNeighbor(c,b);}
  const initial=heights.slice(),limit=thickness*.16,base=z-thickness;
  for(let pass=0;pass<3;pass++){
   const old=heights.slice();
   for(const i of patch){
    if(rimIds.has(i)||flat[i])continue;
    let sum=0,weight=0;
    for(const j of adjacent.get(i)||[]){
     const d=Math.hypot(points[i].x-points[j].x,points[i].y-points[j].y),w=1/Math.max(.05,d);
     sum+=w*old[j];weight+=w;
    }
    if(weight)heights[i]=clamp(old[i]*.6+sum/weight*.4,Math.max(base,initial[i]-limit),Math.min(z-1e-9,initial[i]+limit));
   }
  }
  // Fit a local tangent plane to the relaxed patch, with the same shared
  // vertex normal on every incident triangle. The section seam stays fixed.
  for(const i of patch){
   if(rimIds.has(i)||flat[i])continue;
   let xx=0,xy=0,yy=0,xz=0,yz=0;
   for(const j of adjacent.get(i)||[]){
    const x=points[j].x-points[i].x,y=points[j].y-points[i].y,h=heights[j]-heights[i],w=1/Math.max(.0025,x*x+y*y);
    xx+=x*x*w;xy+=x*y*w;yy+=y*y*w;xz+=x*h*w;yz+=y*h*w;
   }
   const det=xx*yy-xy*xy;
   if(det<1e-9)continue;
   const gx=(xz*yy-yz*xy)/det,gy=(yz*xx-xz*xy)/det,l=Math.hypot(gx,gy,1);
   const a=normals[i],nx=.25*a[0]-.75*gx/l,ny=.25*a[1]-.75*gy/l,nz=.25*a[2]+.75/l,k=Math.hypot(nx,ny,nz);
   normals[i]=[nx/k,ny/k,nz/k];
  }
 }
 const put=(out,i,h)=>out.push(points[i].x,points[i].y,h);
 let bevelArea=0,covered=0;
 for(const [a,b,c] of triangles){
  const cap=flat[a]&&flat[b]&&flat[c],out=cap?caps:bevels;
  if(!cap)bevelArea+=cross(points[a],points[b],points[c])/2;
  for(const i of [a,b,c])put(out,i,heights[i]);for(const i of [c,b,a])put(out,i,-heights[i]);
  if(!cap){for(const i of [a,b,c])bevelNormals.push(...normals[i]);for(const i of [c,b,a])bevelNormals.push(normals[i][0],normals[i][1],-normals[i][2]);}
 }
 const base=z-thickness;
 for(const {a,b,c} of rim){
  const u=points[a],v=points[b];if(distances[c]>=.25)covered+=Math.hypot(v.x-u.x,v.y-u.y);
  put(walls,a,-base);put(walls,b,-base);put(walls,b,base);
  put(walls,a,-base);put(walls,b,base);put(walls,a,base);
 }
 return {caps,walls,bevels,bevelNormals,area:p.area,width,meanWidth:bevelArea/p.perimeter,perimeter:p.perimeter,edgeCoverage:covered/p.perimeter,triangles:triangles.length,quads:p.quads,patches:p.patches,sections:p.sections};
}
const api=Object.freeze({plan,surface});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DSweep=api;
})(globalThis);
