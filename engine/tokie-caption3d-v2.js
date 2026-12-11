/* Caption3D V2 phase 3: explicit solid mesh and inward bevel, no texture-dependent silhouette. */
(function(root){
"use strict";
function signedArea(ring){
 let a=0;for(let i=0,j=ring.length-1;i<ring.length;j=i++)a+=ring[j].x*ring[i].y-ring[i].x*ring[j].y;return a/2;
}
// All rings have material on their left. Positive offsets shrink solid strokes,
// including expanding hole boundaries. No Three.js ExtrudeGeometry is used.
function insetRing(ring,width,T){
 return ring.map((p,i)=>{
  const a=ring[(i+ring.length-1)%ring.length],b=ring[(i+1)%ring.length];
  const ax=p.x-a.x,ay=p.y-a.y,bx=b.x-p.x,by=b.y-p.y,al=Math.hypot(ax,ay),bl=Math.hypot(bx,by);
  if(al<1e-9||bl<1e-9)return p.clone();
  const nx=-ay/al,ny=ax/al,mx=-by/bl,my=bx/bl,den=1+nx*mx+ny*my;
  if(den<.0001)return p.clone();
  let dx=(nx+mx)/den,dy=(ny+my)/den;const limit=Math.max(1,Math.hypot(dx,dy)/3);
  dx/=limit;dy/=limit;
  return new T.Vector2(p.x+dx*width,p.y+dy*width);
 });
}
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
// Quadratic orientation along a linear offset, evaluated at endpoints and
// its interior extremum: no cap triangle may invert or collapse at any layer.
function triangleSafe(original,target,faces){
 for(const [i,j,k] of faces){
  const a=cross(original[i],original[j],original[k]);
  if(Math.abs(a)<1e-12)continue;
  const b=cross(target[i],target[j],target[k])/a;
  const mid=cross({x:(original[i].x+target[i].x)/2,y:(original[i].y+target[i].y)/2},{x:(original[j].x+target[j].x)/2,y:(original[j].y+target[j].y)/2},{x:(original[k].x+target[k].x)/2,y:(original[k].y+target[k].y)/2})/a;
  const q=2*(b+1-2*mid),l=b-1-q,at=q>0?Math.max(0,Math.min(1,-l/(2*q))):0;
  if(!Number.isFinite(b)||!Number.isFinite(mid)||Math.min(1,b,1+l*at+q*at*at)<.04)return false;
 }
 return true;
}
// Check that non-neighbour boundary edges cannot cross during the offset.
// Use swept AABBs, then exact candidate times (orientation roots) and the
// intervals between them. Bound the work for pathological long captions.
function boundariesSafe(original,target){
 const edges=[];let work=0;
 for(let r=0;r<original.length;r++){
  const a=original[r],b=target[r];
  for(let i=0;i<a.length;i++){
   const j=(i+1)%a.length,p=[a[i],a[j],b[i],b[j]];
   edges.push({r,i,j,a:a[i],b:a[j],c:b[i],d:b[j],minX:Math.min(...p.map(v=>v.x)),maxX:Math.max(...p.map(v=>v.x)),minY:Math.min(...p.map(v=>v.y)),maxY:Math.max(...p.map(v=>v.y))});
  }
 }
 const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
 const at=(e,t)=>[mix(e.a,e.c,t),mix(e.b,e.d,t)];
 function intersects(a,b,c,d){
  const e=1e-8;
  if(Math.max(a.x,b.x)+e<Math.min(c.x,d.x)||Math.max(c.x,d.x)+e<Math.min(a.x,b.x)||Math.max(a.y,b.y)+e<Math.min(c.y,d.y)||Math.max(c.y,d.y)+e<Math.min(a.y,b.y))return false;
  const s=x=>x>e?1:x<-e?-1:0;
  return s(cross(a,b,c))*s(cross(a,b,d))<=0&&s(cross(c,d,a))*s(cross(c,d,b))<=0;
 }
 function roots(a,m,b,times){
  const q=2*(b+a-2*m),l=b-a-q;
  const add=x=>{if(Number.isFinite(x)&&x>0&&x<1)times.push(x);};
  if(Math.abs(q)<1e-12){if(Math.abs(l)>1e-12)add(-a/l);return;}
  const disc=l*l-4*q*a;if(disc>=0){const s=Math.sqrt(disc);add((-l-s)/(2*q));add((-l+s)/(2*q));}
 }
 edges.sort((a,b)=>a.minX-b.minX);
 for(let i=0;i<edges.length;i++)for(let j=i+1;j<edges.length;j++){
  const a=edges[i],b=edges[j];if(b.minX>a.maxX+1e-8)break;
  if(++work>250000)return false;
  if(a.maxY+1e-8<b.minY||b.maxY+1e-8<a.minY)continue;
  if(a.r===b.r&&(a.i===b.j||a.j===b.i))continue;
  const times=[0,1],samples=[0,.5,1].map(t=>{const [p,q]=at(a,t),[u,v]=at(b,t);return [cross(p,q,u),cross(p,q,v),cross(u,v,p),cross(u,v,q)];});
  for(let k=0;k<4;k++)roots(samples[0][k],samples[1][k],samples[2][k],times);
  // Collinear motion can change overlap without an orientation root.
  for(const [p,P] of [[a.a,a.c],[a.b,a.d]])for(const [q,Q] of [[b.a,b.c],[b.b,b.d]])for(const axis of ["x","y"]){
   const start=p[axis]-q[axis],delta=P[axis]-Q[axis]-start,t=-start/delta;
   if(Number.isFinite(t)&&t>0&&t<1)times.push(t);
  }
  times.sort((x,y)=>x-y);
  for(let k=0;k<times.length;k++){
   const values=k===0?[times[k]]:[times[k],(times[k-1]+times[k])/2];
   for(const t of values)if(intersects(...at(a,t),...at(b,t)))return false;
  }
 }
 return true;
}
function solidGeometry(T,regions,depth,options={}){
 if(!T?.ShapeUtils||!T?.BufferGeometry||!Number.isFinite(depth)||depth<=0||depth>256)throw Error("3D字幕V2: 不正な押し出し深さ");
 if(!Array.isArray(regions)||!regions.length)throw Error("3D字幕V2: 輪郭がありません");
 const caps=[],walls=[],bevels=[],z=depth/2,report=[];
 const requested=options.bevelEnabled?Math.max(0,Math.min(32,Number(options.bevelSize)||0)):0;
 const requestedDepth=Math.max(0,Math.min(z*.98,Number(options.bevelThickness)||0));
 const segments=Math.max(1,Math.min(12,Math.round(Number(options.bevelSegments)||1)));
 function ringOf(points,ccw){
  if(!Array.isArray(points)||points.length<3)throw Error("3D字幕V2: 不正な輪郭");
  const ring=[];
  for(const p of points){
   if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error("3D字幕V2: 不正な座標");
   const prev=ring.at(-1);if(!prev||prev.x!==p.x||prev.y!==p.y)ring.push(new T.Vector2(p.x,p.y));
  }
  if(ring.length>1&&ring[0].equals(ring.at(-1)))ring.pop();
  const a=signedArea(ring);if(ring.length<3||Math.abs(a)<1e-9)throw Error("3D字幕V2: 退化した輪郭");
  if((a>0)!==ccw)ring.reverse();return ring;
 }
 const put=(out,p,h)=>out.push(p.x,p.y,h);
 function bridge(out,lower,upper,z0,z1){
  for(let i=0;i<lower.length;i++){
   const j=(i+1)%lower.length,a=lower[i],b=lower[j],c=upper[j],d=upper[i];
   put(out,a,z0);put(out,b,z0);put(out,c,z1);
   put(out,a,z0);put(out,c,z1);put(out,d,z1);
  }
 }
 for(const region of regions){
  const outer=ringOf(region.outer,true),holes=(region.holes||[]).map(h=>ringOf(h,false)),rings=[outer,...holes],points=rings.flat();
  const faces=T.ShapeUtils.triangulateShape(outer,holes);
  const expected=rings.reduce((sum,r)=>sum+signedArea(r),0);if(expected<=0)throw Error("3D字幕V2: 穴の面積が不正です");
  let width=0,thickness=0,inner=rings;
  if(requested>0&&requestedDepth>0){
   for(let w=requested,attempt=0;attempt<8&&w>=.01;attempt++,w/=2){
    const candidate=rings.map(r=>insetRing(r,w,T));
    if(!candidate.every((r,i)=>signedArea(r)*signedArea(rings[i])>0))continue;
    const candidatePoints=candidate.flat(),area=candidate.reduce((sum,r)=>sum+signedArea(r),0);
    // Earcut may omit collinear boundary points. Reject any offset for which
    // the original triangulation no longer covers the inset cap exactly.
    const covered=faces.reduce((sum,[a,b,c])=>sum+Math.abs(cross(candidatePoints[a],candidatePoints[b],candidatePoints[c]))/2,0);
    if(area<=0||Math.abs(covered-area)>Math.max(1e-6,area*1e-5))continue;
    if(!triangleSafe(points,candidatePoints,faces)||!boundariesSafe(rings,candidate))continue;
    width=w;thickness=requestedDepth*w/requested;inner=candidate;break;
   }
  }
  report.push({width,depth:thickness});
  const capPoints=inner.flat(),capArea=inner.reduce((sum,r)=>sum+signedArea(r),0);
  let actual=0;
  for(const face of faces){
   let [a,b,c]=face.map(i=>capPoints[i]);const orientation=cross(a,b,c);
   if(Math.abs(orientation)<1e-12)continue;actual+=Math.abs(orientation)/2;
   if(orientation<0)[b,c]=[c,b];
   put(caps,a,z);put(caps,b,z);put(caps,c,z);
   put(caps,c,-z);put(caps,b,-z);put(caps,a,-z);
  }
  if(capArea<=0||Math.abs(actual-capArea)>Math.max(1e-6,capArea*1e-5))throw Error("3D字幕V2: 面の三角形分割に失敗");
  for(let r=0;r<rings.length;r++){
   const ring=rings[r];
   bridge(walls,ring,ring,-z+thickness,z-thickness);
   if(!width)continue;
   // Match the same vertex correspondence on every intermediate ring.
   let prev=ring,prevZ=z-thickness;
   for(let step=1;step<=segments;step++){
    const angle=step/segments*Math.PI/2,f=1-Math.cos(angle),nextZ=z-thickness+thickness*Math.sin(angle);
    const next=step===segments?inner[r]:ring.map((p,i)=>new T.Vector2(p.x+(inner[r][i].x-p.x)*f,p.y+(inner[r][i].y-p.y)*f));
    bridge(bevels,prev,next,prevZ,nextZ);
    bridge(bevels,next,prev,-nextZ,-prevZ);
    prev=next;prevZ=nextZ;
   }
  }
 }
 const g=new T.BufferGeometry(),positions=new Float32Array(caps.length+walls.length+bevels.length);positions.set(caps);positions.set(walls,caps.length);positions.set(bevels,caps.length+walls.length);
 g.setAttribute("position",new T.BufferAttribute(positions,3));g.addGroup(0,caps.length/3,0);g.addGroup(caps.length/3,walls.length/3,1);
 if(bevels.length)g.addGroup((caps.length+walls.length)/3,bevels.length/3,2);
 g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
 g.userData.caption3DVersion=2;g.userData.extrusionDepth=depth;g.userData.bevelRegions=report;
 return g;
}
function regionsFromMask(contours,loops,width,height,scale,offsetX=0,offsetY=0){
 if(!Number.isFinite(scale)||scale<=0)throw Error("3D字幕V2: 不正な輪郭スケール");
 const rows=contours.nestLoops(loops);
 const points=row=>row.points.map(p=>({x:(p.x-width/2)/scale+offsetX,y:(height/2-p.y)/scale+offsetY}));
 return rows.filter(row=>row.depth%2===0).map(row=>({outer:points(row),holes:rows.filter(h=>h.parent===row&&h.depth===row.depth+1).map(points)}));
}
async function load(T,spec,options,layout,contours){
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
 if(!ctx)throw Error("3D字幕V2: Canvasを作成できません");
 const scale=Math.min(3,4096/Math.max(layout.width,layout.height),Math.sqrt(3500000/(layout.width*layout.height)));
 canvas.width=Math.max(2,Math.floor(layout.width*scale));canvas.height=Math.max(2,Math.floor(layout.height*scale));
 const s=Math.min(canvas.width/layout.width,canvas.height/layout.height),anchor=spec.anchor||[50,50],offsetX=(.5-anchor[0]/100)*layout.width,offsetY=(anchor[1]/100-.5)*layout.height;
 ctx.setTransform(s,0,0,s,(canvas.width-layout.width*s)/2,(canvas.height-layout.height*s)/2);
 ctx.font=spec.font;ctx.textAlign="center";ctx.textBaseline="alphabetic";ctx.fillStyle="#fff";ctx.fillText(spec.text,layout.x,layout.y);
 const loops=contours.traceAlpha(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{threshold:96,tolerance:.25,minArea:.5});
 const regions=regionsFromMask(contours,loops,canvas.width,canvas.height,s,offsetX,offsetY);
 canvas.width=canvas.height=1;
 const key=o=>JSON.stringify([o.extrusionDepth,!!o.bevelEnabled,o.bevelSize,o.bevelThickness,o.bevelSegments]);
 const make=o=>solidGeometry(T,regions,o.extrusionDepth,o);
 let geometryKey=key(options);const geometry=make(options);
 const materials=[0xffffff,0x9ba3af,0xd9e0e8].map(color=>new T.MeshBasicMaterial({color,side:T.FrontSide,toneMapped:false}));
 const model=new T.Mesh(geometry,materials);model.frustumCulled=false;
 return {T,model,projectSized3D:true,contourCount:loops.length,holeCount:regions.reduce((sum,r)=>sum+r.holes.length,0),
  updatePBR(){},updateTime(){},updateGeometry(next){const k=key(next);if(k===geometryKey)return;const replacement=make(next),old=model.geometry;model.geometry=replacement;geometryKey=k;old.dispose();},
  dispose(){model.geometry.dispose();for(const m of materials)m.dispose();}
 };
}
const api=Object.freeze({solidGeometry,regionsFromMask,load});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DV2=api;
})(globalThis);
