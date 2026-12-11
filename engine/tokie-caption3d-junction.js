/* Isolated T-junction experiment: two octagonal prisms, exact exterior union. */
(function junctionModule(root){
"use strict";
const EPS=1e-7;
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,t)=>a.map(x=>x*t),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>Math.hypot(...a);
const unit=a=>mul(a,1/norm(a)),mean=ps=>mul(ps.reduce(add,[0,0,0]),1/ps.length);
const near=(a,b)=>norm(sub(a,b))<EPS;
function clean(ps){const a=[];for(const p of ps)if(!a.length||!near(p,a.at(-1)))a.push(p);if(a.length>1&&near(a[0],a.at(-1)))a.pop();return a;}
function polygonArea(ps){let n=[0,0,0];for(let i=1;i+1<ps.length;i++)n=add(n,cross(sub(ps[i],ps[0]),sub(ps[i+1],ps[0])));return norm(n)/2;}
function prism(axis,from,to,width,depth,corner){
 if(![from,to,width,depth,corner].every(Number.isFinite)||to<=from||width<=0||depth<=0||corner<=0||corner>=1||!["x","y"].includes(axis))throw Error("Invalid octagonal prism");
 const w=width/2,h=depth/2,c=corner;
 const profile=[[-w*(1-c),-h],[w*(1-c),-h],[w,-h*(1-c)],[w,h*(1-c)],[w*(1-c),h],[-w*(1-c),h],[-w,h*(1-c)],[-w,-h*(1-c)]];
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
const api=Object.freeze({prism,build,geometry});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DJunction=api;
})(globalThis);
