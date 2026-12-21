/* Clip a closed caption BufferGeometry in local coordinates and triangulate its cut faces. */
(function(root){
"use strict";
function cut(T,geometry,{axis="x",position=0,invert=false}={}){
 if(!["x","y","z"].includes(axis)||!Number.isFinite(position)||position< -100||position>100||typeof invert!=="boolean")throw Error("字幕切断設定が不正です。");
 const pos=geometry.getAttribute("position"),norm=geometry.getAttribute("normal"),uv=geometry.getAttribute("uv"),idx=geometry.index;
 if(!pos||!norm||!uv)throw Error("字幕の頂点属性が不足しています。");
 geometry.computeBoundingBox();const box=geometry.boundingBox,k={x:0,y:1,z:2}[axis],sign=invert?-1:1;
 const lo=box.min.getComponent(k),hi=box.max.getComponent(k),plane=(lo+hi)/2+sign*position*(hi-lo)/200;
 const eps=Math.max(1e-7,box.getSize(new T.Vector3()).length()*1e-7);
 if(position===100)return geometry.clone();
 if(position===-100){
  const empty=new T.BufferGeometry();
  for(const [name,size] of [["position",3],["normal",3],["uv",2]])empty.setAttribute(name,new T.Float32BufferAttribute([],size));
  empty.boundingBox=new T.Box3();empty.boundingSphere=new T.Sphere(new T.Vector3(),0);return empty;
 }
 const count=idx?idx.count:pos.count;if(count>3000000)throw Error("字幕切断の頂点数上限を超えています。");
 const vertices=[],normals=[],tex=[],groups=[],segments=[];
 const vertex=i=>({p:new T.Vector3().fromBufferAttribute(pos,i),n:new T.Vector3().fromBufferAttribute(norm,i),u:new T.Vector2().fromBufferAttribute(uv,i)});
 const distance=v=>sign*(v.p.getComponent(k)-plane);
 function lerp(a,b,t){return {p:a.p.clone().lerp(b.p,t),n:a.n.clone().lerp(b.n,t).normalize(),u:a.u.clone().lerp(b.u,t)};}
 function emit(v){vertices.push(v.p.x,v.p.y,v.p.z);normals.push(v.n.x,v.n.y,v.n.z);tex.push(v.u.x,v.u.y);}
 const sourceGroups=geometry.groups.length?geometry.groups:[{start:0,count,materialIndex:0}];
 for(const group of sourceGroups){
  const start=vertices.length/3;
  for(let j=group.start;j<group.start+group.count;j+=3){
   const tri=[0,1,2].map(d=>vertex(idx?idx.getX(j+d):j+d)),ds=tri.map(distance),poly=[],cross=[];
   for(let e=0;e<3;e++){
    const a=tri[e],b=tri[(e+1)%3],da=ds[e],db=ds[(e+1)%3];
    if(da<=eps)poly.push(a);
    if((da< -eps&&db>eps)||(da>eps&&db< -eps)){const v=lerp(a,b,da/(da-db));poly.push(v);cross.push(v.p);}
    else if(Math.abs(da)<=eps)cross.push(a.p);
   }
    for(let e=1;e+1<poly.length;e++){
     if(poly[e].p.clone().sub(poly[0].p).cross(poly[e+1].p.clone().sub(poly[0].p)).lengthSq()<=eps**4)continue;
     emit(poly[0]);emit(poly[e]);emit(poly[e+1]);
    }
   if(ds.some(d=>d< -eps)&&ds.some(d=>d>eps)){
    const unique=cross.filter((p,i)=>cross.findIndex(q=>q.distanceToSquared(p)<=eps*eps)===i);
    if(unique.length===2&&unique[0].distanceToSquared(unique[1])>eps*eps)segments.push(unique);
    }else if(ds.filter(d=>Math.abs(d)<=eps).length===2&&ds.some(d=>d< -eps)){
     segments.push(tri.filter((_,i)=>Math.abs(ds[i])<=eps).map(v=>v.p));
    }
  }
  groups.push({start,count:vertices.length/3-start,materialIndex:group.materialIndex});
 }
 if(segments.length){
  const normal=new T.Vector3();normal.setComponent(k,sign);
  const u=new T.Vector3();u.setComponent((k+1)%3,1);const v=normal.clone().cross(u);
  const textScale=Math.max(1,Math.min(box.max.x-box.min.x,box.max.y-box.min.y));
  const nodes=[],lookup=new Map(),edges=new Map(),adj=[],weld=Math.min(eps*64,textScale*0.0001);
  const node=p=>{
   const [x,y,z]=[p.x,p.y,p.z].map(n=>Math.floor(n/weld));
   for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++){
    const bucket=lookup.get([x+a,y+b,z+c].join(","));
    if(bucket)for(const i of bucket)if(nodes[i].distanceToSquared(p)<=weld*weld)return i;
   }
   const key=[x,y,z].join(","),i=nodes.length;
   if(!lookup.has(key))lookup.set(key,[]);lookup.get(key).push(i);nodes.push(p);adj.push([]);return i;
  };
  for(const [a,b] of segments){
   const x=node(a),y=node(b);if(x===y)continue;
   const key=Math.min(x,y)+":"+Math.max(x,y);
   if(edges.has(key))edges.delete(key);else edges.set(key,[x,y]);
  }
  for(const [x,y] of edges.values()){adj[x].push(y);adj[y].push(x);}
  // Bevel triangulation can place the two ends of a seam slightly apart.
  // Join only nearby open ends, keeping distinct contours separate.
  const open=adj.flatMap((a,i)=>a.length===1?[i]:[]),seamLimit=Math.min(eps*10000,textScale*0.005),seamBuckets=new Map();
  const cell=p=>p.toArray().map(n=>Math.floor(n/seamLimit));
  for(const i of open){const key=cell(nodes[i]).join(",");if(!seamBuckets.has(key))seamBuckets.set(key,[]);seamBuckets.get(key).push(i);}
  for(const i of open){
   if(adj[i].length!==1)continue;
   let best=-1,dist=seamLimit*seamLimit;const [x,y,z]=cell(nodes[i]);
   for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++)
    for(const j of seamBuckets.get([x+a,y+b,z+c].join(","))||[])if(i!==j&&adj[j].length===1){
     const d=nodes[i].distanceToSquared(nodes[j]);if(d<dist){dist=d;best=j;}
    }
   if(best!==-1){adj[i].push(best);adj[best].push(i);}
  }
  if(adj.some(a=>a.length&&a.length!==2))throw Error("字幕の切断境界を閉じられません。切断位置を少し変更してください。");
  const seen=new Set(),rings=[];
  for(let i=0;i<nodes.length;i++){
   if(seen.has(i)||!adj[i].length)continue;
   let at=i,prev=-1;const ring=[];
   do{if(seen.has(at))throw Error("字幕の切断境界が不正です。");seen.add(at);ring.push(nodes[at]);const next=adj[at].find(n=>n!==prev);prev=at;at=next;}while(at!==i);
   if(ring.length>=3)rings.push(ring);
  }
  const project=p=>new T.Vector2(p.dot(u),p.dot(v));
  const corners=[];
  for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])corners.push(project(new T.Vector3(x,y,z)));
  const uvMin=new T.Vector2(Math.min(...corners.map(p=>p.x)),Math.min(...corners.map(p=>p.y)));
  const uvSize=new T.Vector2(Math.max(...corners.map(p=>p.x)),Math.max(...corners.map(p=>p.y))).sub(uvMin);
  const projected=rings.map(r=>r.map(project));
  const inside=(p,ring)=>{let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)yes=!yes;}return yes;};
  const depths=projected.map((r,i)=>projected.reduce((n,s,j)=>n+(i!==j&&inside(r[0],s)?1:0),0));
  const capStart=vertices.length/3;
  for(let i=0;i<rings.length;i++){
   if(depths[i]%2)continue;
   const holes=projected.map((r,j)=>j).filter(j=>depths[j]===depths[i]+1&&inside(projected[j][0],projected[i]));
   const flat=[...rings[i],...holes.flatMap(j=>rings[j])];
   const faces=T.ShapeUtils.triangulateShape(projected[i].map(p=>p.clone()),holes.map(j=>projected[j].map(p=>p.clone())));
   for(const face of faces){
    const points=face.map(j=>flat[j]);
    if(points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).dot(normal)<0)[points[1],points[2]]=[points[2],points[1]];
    for(const p of points){const q=project(p).sub(uvMin);q.set(q.x/Math.max(eps,uvSize.x),q.y/Math.max(eps,uvSize.y));emit({p,n:normal,u:q});}
   }
  }
  groups.push({start:capStart,count:vertices.length/3-capStart,materialIndex:0});
 }
 const out=new T.BufferGeometry();
 out.setAttribute("position",new T.Float32BufferAttribute(vertices,3));out.setAttribute("normal",new T.Float32BufferAttribute(normals,3));out.setAttribute("uv",new T.Float32BufferAttribute(tex,2));
 for(const g of groups)if(g.count)out.addGroup(g.start,g.count,g.materialIndex);
 out.computeBoundingBox();out.computeBoundingSphere();return out;
}
const api=Object.freeze({cut});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaptionCut=api;
})(globalThis);
