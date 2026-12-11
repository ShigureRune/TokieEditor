/* Isolated T-junction experiment: two octagonal prisms, exact exterior union. */
(function junctionModule(root){
"use strict";
const EPS=1e-7;
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,t)=>a.map(x=>x*t),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>Math.hypot(...a);
const unit=a=>mul(a,1/norm(a)),mean=ps=>mul(ps.reduce(add,[0,0,0]),1/ps.length);
const near=(a,b)=>norm(sub(a,b))<EPS;
function clean(ps){const a=[];for(const p of ps)if(!a.length||!near(p,a.at(-1)))a.push(p);if(a.length>1&&near(a[0],a.at(-1)))a.pop();return a;}
function polygonArea(ps){let n=[0,0,0];for(let i=1;i+1<ps.length;i++)n=add(n,cross(sub(ps[i],ps[0]),sub(ps[i+1],ps[0])));return norm(n)/2;}
function prism(axis,from,to,width,depth,corner,profileOptions=null){
 if(![from,to,width,depth,corner].every(Number.isFinite)||to<=from||width<=0||depth<=0||corner<=0||corner>=1||!["x","y"].includes(axis))throw Error("Invalid octagonal prism");
 const w=width/2,h=depth/2,c=corner;
 const cut=Math.min(w*.98,profileOptions?.width??w*c),rise=Math.min(h*.98,profileOptions?.depth??h*c);
 const profile=[[-w+cut,-h],[w-cut,-h],[w,-h+rise],[w,h-rise],[w-cut,h],[-w+cut,h],[-w,h-rise],[-w,-h+rise]];
 const ring=t=>profile.map(([u,z])=>axis==="x"?[t,u,z]:[u,t,z]);
 const a=ring(from),b=ring(to),center=axis==="x"?[(from+to)/2,0,0]:[0,(from+to)/2,0];
 const faces=[a.slice(),b.slice(),...a.map((p,i)=>[p,a[(i+1)%8],b[(i+1)%8],b[i]])].map(ps=>{
  let n=unit(cross(sub(ps[1],ps[0]),sub(ps[2],ps[0])));
  if(dot(n,sub(mean(ps),center))<0){ps.reverse();n=mul(n,-1);}
  return {ps,n,d:dot(n,ps[0])};
 });
 return {faces,center};
}
function split(ps,plane){
 const inside=[],outside=[];
 for(let i=0;i<ps.length;i++){
  const a=ps[i],b=ps[(i+1)%ps.length],u=dot(plane.n,a)-plane.d,v=dot(plane.n,b)-plane.d;
  if(u<=EPS)inside.push(a);if(u>=-EPS)outside.push(a);
  if((u>EPS&&v< -EPS)||(u< -EPS&&v>EPS)){const p=add(a,mul(sub(b,a),u/(u-v)));inside.push(p);outside.push(p);}
 }
 return [clean(inside),clean(outside)];
}
// Subtract the other convex volume from each face. Retain one copy of
// co-oriented coplanar outer surfaces; discard opposed internal surfaces.
function exposed(a,b,priority,source){
 const out=[];
 for(const f of a.faces){
  let rest=f.ps;
  if(priority&&b.faces.some(g=>dot(g.n,f.n)>1-EPS&&Math.abs(g.d-f.d)<EPS)){out.push({...f,source});continue;}
  for(const plane of b.faces){
   if(rest.length<3)break;
   const ds=rest.map(p=>dot(plane.n,p)-plane.d);
   if(ds.every(d=>d<=EPS))continue;
   if(ds.every(d=>d>=-EPS)){out.push({...f,ps:rest,source});rest=[];break;}
   const [inside,outside]=split(rest,plane);
   if(outside.length>=3&&polygonArea(outside)>EPS)out.push({...f,ps:outside,source});
   rest=inside;
  }
 }
 return out;
}
function mesh(faces){
 // Weld clipped faces, including vertices in the middle of neighboring
 // polygon edges. This removes T-junction cracks before triangulation.
 const vertices=[];
 const weld=p=>{let i=vertices.findIndex(q=>near(p,q));if(i<0){i=vertices.length;vertices.push(p);}return i;};
 const polygons=faces.filter(f=>polygonArea(f.ps)>EPS).map(f=>({...f,ids:f.ps.map(weld)}));
 const boundaryCount=vertices.length,triangles=[],normals=[],sources=[];
 for(const f of polygons){
  const ring=[];
  for(let k=0;k<f.ids.length;k++){
   const a=f.ids[k],b=f.ids[(k+1)%f.ids.length],u=vertices[a],v=vertices[b],dir=sub(v,u),len=dot(dir,dir);
   if(len<EPS*EPS)continue;
   const cuts=[{id:a,t:0}];
   for(let j=0;j<boundaryCount;j++){if(j===a||j===b)continue;
    const delta=sub(vertices[j],u),t=dot(delta,dir)/len;
    if(t>EPS&&t<1-EPS&&norm(sub(delta,mul(dir,t)))<EPS)cuts.push({id:j,t});
   }
   cuts.sort((a,b)=>a.t-b.t);ring.push(...cuts.map(x=>x.id));
  }
  if(ring.length<3)continue;
  const c=weld(mean(ring.map(i=>vertices[i])));
  for(let k=0;k<ring.length;k++){const a=ring[k],b=ring[(k+1)%ring.length];
   if(norm(cross(sub(vertices[a],vertices[c]),sub(vertices[b],vertices[c])))<=EPS*EPS)continue;
   triangles.push([c,a,b]);normals.push(f.n);sources.push(f.source);
  }
 }
 const edges=new Map();let volume=0;
 for(const [a,b,c] of triangles){
  volume+=dot(vertices[a],cross(vertices[b],vertices[c]))/6;
  for(const [u,v] of [[a,b],[b,c],[c,a]]){const k=u<v?u+":"+v:v+":"+u,e=edges.get(k)||{count:0,winding:0};e.count++;e.winding+=u<v?1:-1;edges.set(k,e);}
 }
 const closed=edges.size>0&&[...edges.values()].every(e=>e.count===2&&e.winding===0);
 return {vertices,triangles,normals,sources,closed,volume,openEdges:[...edges.values()].filter(e=>e.count!==2||e.winding!==0).length};
}
function build({width=24,branchWidth=18,depth=18,branchDepth=16,corner=.35,insertion=3,joined=true}={}){
 const a=prism("x",-48,48,width,depth,corner),b=prism("y",-insertion,48,branchWidth,branchDepth,corner);
 const faces=joined?[...exposed(a,b,true,0),...exposed(b,a,false,1)]:[...a.faces.map(f=>({...f,source:0})),...b.faces.map(f=>({...f,source:1}))];
 return mesh(faces);
}
function geometry(T,options){
 const m=build(options),p=[],n=[],groups=[];
 for(let i=0;i<m.triangles.length;i++){for(const j of m.triangles[i]){p.push(...m.vertices[j]);n.push(...m.normals[i]);}
  const last=groups.at(-1);if(last&&last.materialIndex===m.sources[i])last.count+=3;else groups.push({start:i*3,count:3,materialIndex:m.sources[i]});
 }
 const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setAttribute("normal",new T.Float32BufferAttribute(n,3));for(const q of groups)g.addGroup(q.start,q.count,q.materialIndex);
 g.computeBoundingBox();g.computeBoundingSphere();g.userData.junction={closed:m.closed,volume:m.volume,openEdges:m.openEdges,triangles:m.triangles.length};return g;
}
// Recognize a complete T-shaped ink region, not an arbitrary subset of a
// glyph. The exact eight outline corners must match two orthogonal rectangles.
// Rotated and mirrored Ts are allowed; holes and non-T outlines are rejected.
function fitT(rings){
 if(rings.length!==1||rings[0].length<8||rings[0].length>64)return null;
 const raw=rings[0];let diameter=0;
 for(const p of raw)diameter=Math.max(diameter,Math.hypot(p.x-raw[0].x,p.y-raw[0].y));
 const tol=Math.max(1e-7,diameter*1e-7);
 let ring=raw.filter((p,i)=>Math.hypot(p.x-raw[(i+raw.length-1)%raw.length].x,p.y-raw[(i+raw.length-1)%raw.length].y)>tol);
 for(let pass=0;pass<2;pass++)ring=ring.filter((p,i,a)=>{
  const u=a[(i+a.length-1)%a.length],v=a[(i+1)%a.length],dx=v.x-u.x,dy=v.y-u.y,l=Math.hypot(dx,dy);
  return l<tol||Math.abs((p.x-u.x)*dy-(p.y-u.y)*dx)/l>tol||(p.x-u.x)*(v.x-p.x)+(p.y-u.y)*(v.y-p.y)<0;
 });
 if(ring.length!==8)return null;
 const origin=ring[0],a=ring[1],length=Math.hypot(a.x-origin.x,a.y-origin.y);
 if(length<tol)return null;
 const unique=values=>{const out=[];for(const v of values.sort((a,b)=>a-b))if(!out.length||Math.abs(v-out.at(-1))>tol)out.push(v);return out;};
 for(let turn=0;turn<4;turn++){
  const ux=(a.x-origin.x)/length,uy=(a.y-origin.y)/length,angle=turn*Math.PI/2;
  const c=Math.cos(angle),s=Math.sin(angle),x=ux*c-uy*s,y=uy*c+ux*s;
  const q=ring.map(p=>{const dx=p.x-origin.x,dy=p.y-origin.y;return {x:dx*x+dy*y,y:-dx*y+dy*x};});
  const xs=unique(q.map(p=>p.x)),ys=unique(q.map(p=>p.y));
  if(xs.length!==4||ys.length!==3)continue;
  const [l,sl,sr,r]=xs,[bottom,join,top]=ys;
  if(Math.min(sl-l,sr-sl,r-sr,join-bottom,top-join)<.1)continue;
  const expected=[[l,bottom],[r,bottom],[r,join],[sr,join],[sr,top],[sl,top],[sl,join],[l,join]];
  const ids=q.map(p=>expected.findIndex(([u,v])=>Math.abs(p.x-u)<=tol&&Math.abs(p.y-v)<=tol));
  if(new Set(ids).size!==8||ids.includes(-1))continue;
  const direction=(ids[1]-ids[0]+8)%8;
  if(![1,7].includes(direction)||ids.some((id,i)=>(ids[(i+1)%8]-id+8)%8!==direction))continue;
  return {l,sl,sr,r,bottom,join,top,x,y,origin,area:(r-l)*(join-bottom)+(sr-sl)*(top-join),perimeter:2*(r-l+top-bottom)};
 }
 return null;
}
function shift(p,x,y){
 const delta=[x,y,0];
 return {center:add(p.center,delta),faces:p.faces.map(f=>({...f,ps:f.ps.map(v=>add(v,delta)),d:f.d+dot(f.n,delta)}))};
}
function captionSurface(fit,z,requested,thickness){
 if(!fit||!Number.isFinite(z)||z<=0||requested<=0||thickness<=0)return null;
 const {l,sl,sr,r,bottom,join,top,x,y,origin}=fit;
 const w=join-bottom,bw=sr-sl,center=(join+bottom)/2,stem=(sl+sr)/2;
 // The second prism penetrates to the center of the first; the union removes
 // all hidden faces. No extra overlapping mesh remains in the caption.
 const profile={width:requested,depth:thickness};
 const a=shift(prism("x",l,r,w,z*2,.35,profile),0,center);
 const b=shift(prism("y",center,top,bw,z*2,.35,profile),stem,0);
 const m=mesh([...exposed(a,b,true,0),...exposed(b,a,false,1)]);
 if(!m.closed||m.volume<=0)return null;
 const caps=[],walls=[],bevels=[],bevelNormals=[];
 let bevelArea=0;
 for(let i=0;i<m.triangles.length;i++){
  const n=m.normals[i],cap=Math.abs(n[2])>1-EPS,wall=Math.abs(n[2])<EPS,out=cap?caps:wall?walls:bevels;
  const ps=m.triangles[i].map(j=>m.vertices[j]);
  for(const p of ps){
   out.push(origin.x+p[0]*x-p[1]*y,origin.y+p[0]*y+p[1]*x,p[2]);
   if(!cap&&!wall)bevelNormals.push(n[0]*x-n[1]*y,n[0]*y+n[1]*x,n[2]);
  }
  if(!cap&&!wall)bevelArea+=Math.abs(cross(sub(ps[1],ps[0]),sub(ps[2],ps[0]))[2])/2;
 }
 const width=Math.min(requested,Math.min(w,bw)*.49);
 return {caps,walls,bevels,bevelNormals,area:fit.area,width,meanWidth:Math.min(width,bevelArea/(2*fit.perimeter)),perimeter:fit.perimeter,edgeCoverage:1,triangles:m.triangles.length,quads:0,patches:0,sections:0,octagonJunction:true};
}
const api=Object.freeze({prism,build,geometry,fitT,captionSurface});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DJunction=api;
})(globalThis);
