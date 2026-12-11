/* V5.1 local tangent-constrained sections; exact outline retained. */
(function localSweep(root){
"use strict";
const EPS=1e-7,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x),dot=(a,b)=>a.x*b.x+a.y*b.y,sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y}),len=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const area=r=>r.reduce((s,p,i)=>{const q=r[(i+1)%r.length];return s+p.x*q.y-p.y*q.x;},0)/2;
function segments(rings){return rings.flatMap(r=>r.map((a,i)=>{const b=r[(i+1)%r.length],d=sub(b,a);return {a,b,d,inv:1/(dot(d,d)||1)};}));}
function distance(p,edges){
 let best=Infinity;
 for(const {a,d,inv} of edges){const v=sub(p,a),t=clamp(dot(v,d)*inv,0,1);best=Math.min(best,(v.x-t*d.x)**2+(v.y-t*d.y)**2);}
 return Math.sqrt(best);
}
function inside(p,rings){
 let hit=false;for(const r of rings)for(let i=0,j=r.length-1;i<r.length;j=i++){
  const a=r[i],b=r[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;
 }return hit;
}
function frames(rings,paths,requested,segmentsCount=4,max=160,sectionSpacing=1){
 const edges=segments(rings),out=[],spacing=Math.max(1,Math.min(4,requested*.8))*clamp(Number(sectionSpacing)||1,1,4);
 // Long branches first. Each frame uses a smoothed local tangent,
 // never the bounding box or a global glyph axis.
 const chains=paths.map(path=>{const ps=path.points,s=[0];for(let i=1;i<ps.length;i++)s.push(s.at(-1)+len(ps[i],ps[i-1]));return {path,ps,s,total:s.at(-1)};}).sort((a,b)=>b.total-a.total);
 function at(chain,t){
  const {s,ps,total}=chain;
  if(chain.path.closed)t=((t%total)+total)%total;else t=clamp(t,0,total);
  let i=1;while(i<s.length-1&&s[i]<t)i++;
  const u=(t-s[i-1])/Math.max(EPS,s[i]-s[i-1]),a=ps[i-1],b=ps[i];
  return {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,radius:a.radius+(b.radius-a.radius)*u};
 }
 for(const chain of chains){
  const {total,path}=chain;if(total<spacing*.7)continue;
  const count=Math.max(1,Math.ceil(total/spacing));
  for(let i=0;i<count;i++){
   const t=(i+.5)*total/count,p=at(chain,t),look=Math.max(spacing*.75,Math.min(p.radius*.7,spacing*2));
   if((path.startJunction&&t<p.radius*.65)||(path.endJunction&&total-t<p.radius*.65))continue;
   const a=at(chain,t-look),b=at(chain,t+look),d=sub(b,a),l=Math.hypot(d.x,d.y);
   if(l<EPS||!inside(p,rings))continue;
   const tangent={x:d.x/l,y:d.y/l},normal={x:-tangent.y,y:tangent.x};
   let lo=-Infinity,hi=Infinity;
   for(const e of edges){
    const q=sub(e.a,p),det=normal.x*e.d.y-normal.y*e.d.x;
    if(Math.abs(det)<EPS)continue;
    const u=(q.x*e.d.y-q.y*e.d.x)/det,v=(q.x*normal.y-q.y*normal.x)/det;
    if(v< -EPS||v>1+EPS)continue;if(u< -EPS)lo=Math.max(lo,u);if(u>EPS)hi=Math.min(hi,u);
   }
   if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi-lo<.1)continue;
   // At junctions a ray can run along a different stroke. Reject it;
   // that small region is handled by a constrained transition patch.
   if(Math.max(-lo,hi)>Math.max(.5,p.radius*2.4)||Math.min(-lo,hi)<Math.max(-lo,hi)*.2)continue;
   const start={x:p.x+normal.x*lo,y:p.y+normal.y*lo},end={x:p.x+normal.x*hi,y:p.y+normal.y*hi};
   const frame={center:p,tangent,normal,start,end,lo,hi,controls:[]};
   if(out.some(f=>{
    const a=cross(start,end,f.start),b=cross(start,end,f.end),c=cross(f.start,f.end,start),d=cross(f.start,f.end,end);
    return a*b< -EPS*EPS&&c*d< -EPS*EPS;
   }))continue;
   const w=Math.min(requested,(hi-lo)*.49),steps=Math.max(2,Math.min(5,segmentsCount));
   const offsets=[lo,lo+w,hi-w,hi,0];
   for(let j=1;j<steps;j++){const q=1-Math.cos(j/steps*Math.PI/2);offsets.push(lo+w*q,hi-w*q);}
   frame.controls=offsets.sort((a,b)=>a-b).filter((v,i,a)=>!i||v-a[i-1]>EPS).map(u=>({x:p.x+normal.x*u,y:p.y+normal.y*u}));
   out.push(frame);if(out.length>=max)return out;
  }
 }
 return out;
}
function plan(rings,faces,paths,requested,segmentsCount=4,budget=8000,{junctionGrid=true,sectionSpacing=1}={}){
 if(!paths?.length||!faces?.length)return null;
 const all=rings.flat(),edges=segments(rings),cuts=frames(rings,paths,requested,segmentsCount,Math.min(160,Math.max(16,Math.floor(budget/40))),sectionSpacing);
 if(!cuts.length)return null;
 let cells=faces.map(ids=>{const p=ids.map(i=>all[i]);return area(p)>0?p:p.reverse();}).filter(p=>area(p)>EPS*EPS);
 const clean=ps=>ps.filter((p,i)=>len(p,ps[(i+ps.length-1)%ps.length])>EPS);
 // Remove seed diagonals wherever adjacent polygons form a convex cell.
 // This lets parallel cuts form true corresponding section strips.
 for(let pass=0;pass<3;pass++){
  const used=new Set(),next=[],owners=new Map(),key=p=>Math.round(p.x/EPS)+":"+Math.round(p.y/EPS);
  for(let i=0;i<cells.length;i++)for(let j=0;j<cells[i].length;j++){
   const a=key(cells[i][j]),b=key(cells[i][(j+1)%cells[i].length]);owners.set(a+"|"+b,{i,j});
  }
  for(let i=0;i<cells.length;i++){
   if(used.has(i))continue;const a=cells[i];let merged=null;
   for(let j=0;j<a.length;j++){
    const hit=owners.get(key(a[(j+1)%a.length])+"|"+key(a[j]));
    if(!hit||hit.i===i||used.has(hit.i))continue;
    const b=cells[hit.i],k=hit.j;
    const p=clean([...Array.from({length:a.length},(_,n)=>a[(j+1+n)%a.length]),...Array.from({length:b.length-2},(_,n)=>b[(k+2+n)%b.length])]);
    if(p.length<=12&&p.every((q,n)=>cross(p[(n+p.length-1)%p.length],q,p[(n+1)%p.length])>=-EPS*EPS)&&Math.abs(area(p)-area(a)-area(b))<EPS*10){
     merged=p;used.add(hit.i);break;
    }
   }
   used.add(i);next.push(merged||a);
  }
  if(next.length===cells.length)break;cells=next;
 }
 // Constrained section cuts. Convex seed cells are split only where
 // the section segment passes through them. Shared cut edges are welded.
 for(const f of cuts){
  const next=[],length=len(f.start,f.end),axis=f.normal;
  for(const cell of cells){
   const ds=cell.map(p=>dot(sub(p,f.center),f.tangent));
   if(!ds.some(d=>d>EPS)||!ds.some(d=>d< -EPS)){next.push(cell);continue;}
   const hits=[];
   for(let i=0;i<cell.length;i++){
    const j=(i+1)%cell.length,a=cell[i],b=cell[j],u=ds[i],v=ds[j];
    if(Math.abs(u)<=EPS)hits.push(dot(sub(a,f.start),axis));
    if(u*v< -EPS*EPS){const t=u/(u-v);hits.push(dot(sub({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t},f.start),axis));}
   }
   if(hits.length<2||Math.min(...hits)<-EPS*8||Math.max(...hits)>length+EPS*8){next.push(cell);continue;}
   const left=[],right=[];
   for(let i=0;i<cell.length;i++){
    const j=(i+1)%cell.length,a=cell[i],b=cell[j],u=ds[i],v=ds[j];
    if(u>=-EPS)left.push(a);if(u<=EPS)right.push(a);
    if(u*v< -EPS*EPS){const t=u/(u-v),p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};left.push(p);right.push(p);}
   }
   const a=clean(left),b=clean(right);
   if(a.length>=3&&b.length>=3&&area(a)>EPS*EPS&&area(b)>EPS*EPS)next.push(a,b);else next.push(cell);
  }
  cells=next;if(cells.length>budget||cells.length*cuts.length>1000000)return null;
 }
 // Add shoulder samples on every cut edge. Weld vertices globally and
 // insert collinear vertices from neighboring cells to prevent T cracks.
 const points=[],bins=new Map(),snap=p=>Math.round(p.x/EPS)+":"+Math.round(p.y/EPS);
 function weld(p){
  const x=Math.round(p.x/EPS),y=Math.round(p.y/EPS),k=snap(p);
  for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){const i=bins.get((x+u)+":"+(y+v));if(i!==undefined&&len(points[i],p)<EPS*1.5)return i;}
  const i=points.length;points.push({x:p.x,y:p.y});bins.set(k,i);return i;
 }
 const polygons=cells.map(c=>c.map(weld));
 for(const f of cuts)for(const p of f.controls)weld(p);
 const boundaryCount=points.length;if(boundaryCount>budget*2||boundaryCount*polygons.length>3500000)return null;
 const triangles=[],edgeMap=new Map(),patchInterior=new Set();let quads=0,patches=0,gridPatches=0,cutoffPatches=0;
 const add=(a,b,c)=>{if(a!==b&&b!==c&&a!==c&&cross(points[a],points[b],points[c])>EPS*EPS)triangles.push([a,b,c]);};
 for(const ids of polygons){
  const ring=[],runs=[];
  for(let i=0;i<ids.length;i++){
   const a=ids[i],b=ids[(i+1)%ids.length],p=points[a],q=points[b],d=sub(q,p),l=dot(d,d);
   if(l<EPS*EPS)continue;
   const inserts=[{id:a,t:0}];
   for(let j=0;j<boundaryCount;j++){
    if(j===a||j===b)continue;
    const v=sub(points[j],p),t=dot(v,d)/l;
    if(t>EPS&&t<1-EPS&&Math.abs(v.x*d.y-v.y*d.x)/Math.sqrt(l)<EPS*2)inserts.push({id:j,t});
   }
   inserts.sort((a,b)=>a.t-b.t);const run=inserts.map(r=>r.id);ring.push(...run);runs.push([...run,b]);
  }
  // When a cell has two opposing section edges, connect their
  // corresponding sample points instead of using a center fan.
  const matching=runs.map((run,i)=>({run,i})).filter(({run})=>cuts.some(f=>run.every(id=>{
   const p=points[id],d=sub(p,f.center),t=dot(d,f.normal);
   return Math.abs(dot(d,f.tangent))<EPS*8&&t>=f.lo-EPS*8&&t<=f.hi+EPS*8;
  })));
  const strip=ids.length===4&&runs.length===4&&matching.length===2&&Math.abs(matching[0].i-matching[1].i)===2&&runs[(matching[0].i+1)%4].length===2&&runs[(matching[0].i+3)%4].length===2;
  if(strip){
   const a=matching[0].run,b=matching[1].run.slice().reverse(),al=len(points[a[0]],points[a.at(-1)]),bl=len(points[b[0]],points[b.at(-1)]);
   let i=0,j=0;
   const t=(row,k,l)=>k+1>=row.length?Infinity:len(points[row[0]],points[row[k+1]])/l;
   while(i+1<a.length||j+1<b.length){
    const u=t(a,i,al),v=t(b,j,bl);
    if(Number.isFinite(u)&&Number.isFinite(v)&&Math.abs(u-v)<1e-5){add(a[i],a[i+1],b[j+1]);add(a[i],b[j+1],b[j]);i++;j++;quads++;}
    else if(u<v){add(a[i],a[++i],b[j]);patches++;}
    else{add(a[i],b[++j],b[j-1]);patches++;}
   }
  }else if(ring.length===3)add(...ring);
  else if(ring.length===4&&ring.every((id,i)=>cross(points[ring[(i+3)%4]],points[id],points[ring[(i+1)%4]])>EPS*EPS)){
   const [a,b,c,d]=ring;
   if(len(points[a],points[c])<=len(points[b],points[d])){add(a,b,c);add(a,c,d);}else{add(a,b,d);add(b,c,d);}quads++;
  }else if(ring.length>2){
   const center={x:ring.reduce((s,i)=>s+points[i].x,0)/ring.length,y:ring.reduce((s,i)=>s+points[i].y,0)/ring.length};
   // Grid-fill-inspired junction patch: keep the shared outer boundary
   // untouched, inset a corresponding loop, then fill the small core.
   // Convex seed cells make this a non-overlapping planar construction.
   const n=ring.length,outerArea=area(ring.map(i=>points[i]));
   const canGrid=junctionGrid&&n>=5&&n<=64&&outerArea>.04&&triangles.length+3*n<=budget;
   if(canGrid){
    const inner=ring.map(i=>weld({x:center.x+(points[i].x-center.x)*.48,y:center.y+(points[i].y-center.y)*.48}));
    const valid=new Set(inner).size===n&&inner.every((id,i)=>cross(center,points[id],points[inner[(i+1)%n]])>EPS*EPS);
    if(valid){
     for(let i=0;i<n;i++){
      const j=(i+1)%n,a=ring[i],b=ring[j],c=inner[j],d=inner[i];
      if(len(points[a],points[c])<=len(points[b],points[d])){add(a,b,c);add(a,c,d);}else{add(a,b,d);add(b,c,d);}
      quads++;patchInterior.add(d);
     }
     const c=weld(center);patchInterior.add(c);
     for(let i=0;i<n;i++)add(c,inner[i],inner[(i+1)%n]);
     gridPatches++;patches++;
    }else{
     const c=weld(center);for(let i=0;i<n;i++)add(c,ring[i],ring[(i+1)%n]);cutoffPatches++;patches++;
    }
   }else{
    const c=weld(center);for(let i=0;i<n;i++)add(c,ring[i],ring[(i+1)%n]);if(junctionGrid)cutoffPatches++;patches++;
   }
  }
  if(triangles.length>budget)return null;
 }
 // Keep only used points. Unused controls must not influence the peak.
 const used=new Set(triangles.flat()),remap=new Map(),compact=[];
 for(const i of used){remap.set(i,compact.length);compact.push(points[i]);}
 for(const ids of triangles)for(let i=0;i<3;i++)ids[i]=remap.get(ids[i]);
 const ps=compact,patchVertices=new Set([...patchInterior].filter(i=>remap.has(i)).map(i=>remap.get(i)));
 let covered=0;
 for(const [a,b,c] of triangles){
  covered+=cross(ps[a],ps[b],ps[c])/2;
  for(const [u,v,w] of [[a,b,c],[b,c,a],[c,a,b]]){
   const k=u<v?u+":"+v:v+":"+u,e=edgeMap.get(k);
   if(e){e.count++;if(e.a===u)return null;}else edgeMap.set(k,{a:u,b:v,c:w,count:1});
  }
 }
 const expected=rings.reduce((s,r)=>s+area(r),0);
 if(Math.abs(covered-expected)>Math.max(1e-5,expected*1e-5)||[...edgeMap.values()].some(e=>e.count>2))return null;
 const rim=[...edgeMap.values()].filter(e=>e.count===1),rimIds=new Set(rim.flatMap(e=>[e.a,e.b])),degree=new Map(),normals=new Map();let perimeter=0;
 for(const {a,b} of rim){
  const p=ps[a],q=ps[b],d=sub(q,p);
  if(distance({x:(p.x+q.x)/2,y:(p.y+q.y)/2},edges)>EPS*12)return null;
  perimeter+=len(p,q);
  for(const i of [a,b]){degree.set(i,(degree.get(i)||0)+1);const n=normals.get(i)||[0,0];n[0]+=d.y;n[1]-=d.x;normals.set(i,n);}
 }
 if(!rim.length||[...degree.values()].some(v=>v!==2)||ps.length*edges.length>3000000)return null;
 const distances=ps.map((p,i)=>rimIds.has(i)?0:distance(p,edges));let reach=0;for(const d of distances)reach=Math.max(reach,d);
 const width=Math.min(requested,reach);if(width<.025)return null;
 const h=Math.max(.025,Math.min(.2,width*.08));
 const gradient=ps.map((p,i)=>rimIds.has(i)||distances[i]>=width?[0,0]:[(distance({x:p.x+h,y:p.y},edges)-distance({x:p.x-h,y:p.y},edges))/(2*h),(distance({x:p.x,y:p.y+h},edges)-distance({x:p.x,y:p.y-h},edges))/(2*h)]);
 // Count actual mesh edges lying on a frame, not just proposed frames.
 const active=cuts.filter(f=>[...edgeMap.values()].some(e=>{
  const a=ps[e.a],b=ps[e.b];
  return Math.abs(dot(sub(a,f.center),f.tangent))<EPS*8&&Math.abs(dot(sub(b,f.center),f.tangent))<EPS*8&&dot(sub(a,f.center),f.normal)>=f.lo-EPS*8&&dot(sub(a,f.center),f.normal)<=f.hi+EPS*8&&dot(sub(b,f.center),f.normal)>=f.lo-EPS*8&&dot(sub(b,f.center),f.normal)<=f.hi+EPS*8;
 }));
 if(!active.length)return null;
 return {points:ps,triangles,rim,rimIds,distances,gradient,rimNormals:normals,width,area:covered,perimeter,quads,patches,sections:active.length,localFrames:active,branchCount:paths.length,patchVertices,gridPatches,cutoffPatches,junctionGrid};
}
const api=Object.freeze({frames,plan});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DLocalSweep=api;
})(globalThis);
