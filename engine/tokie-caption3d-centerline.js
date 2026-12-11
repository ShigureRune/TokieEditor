/* Experimental V3: approximate medial skeleton and local stroke radius.
 * Font outline acquisition remains independent; the raster here is only
 * an analysis grid. It never replaces the visible outline. */
(function(root){
"use strict";
function analyze(rings,{branches=false}={}){
 const edges=rings.flatMap(r=>r.map((a,i)=>({a,b:r[(i+1)%r.length]})));
 if(!edges.length||edges.length>1200)return null;
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const {a} of edges){minX=Math.min(minX,a.x);minY=Math.min(minY,a.y);maxX=Math.max(maxX,a.x);maxY=Math.max(maxY,a.y);}
 const dx=maxX-minX,dy=maxY-minY;
 if(!(dx>0&&dy>0))return null;
 const scale=Math.min(4,250/Math.max(dx,dy),Math.sqrt(56000/(dx*dy)));
 if(scale<.2)return null;
 const w=Math.ceil(dx*scale)+4,h=Math.ceil(dy*scale)+4,n=w*h;
 if(n>65536)return null;
 const x0=minX-2/scale,y0=minY-2/scale,mask=new Uint8Array(n);
 // Even-odd scanline fill, retaining holes. Pixel centers are sampled.
 for(let y=1;y<h-1;y++){
  const yy=y0+(y+.5)/scale,xs=[];
  for(const {a,b} of edges)if((a.y>yy)!==(b.y>yy))xs.push(a.x+(yy-a.y)*(b.x-a.x)/(b.y-a.y));
  xs.sort((a,b)=>a-b);
  for(let i=0;i+1<xs.length;i+=2){
   const first=Math.max(1,Math.ceil((xs[i]-x0)*scale-.5)),end=Math.min(w-1,Math.ceil((xs[i+1]-x0)*scale-.5));
   for(let x=first;x<end;x++)mask[y*w+x]=1;
  }
 }
 const dist=new Float32Array(n),diag=Math.SQRT2;
 for(let i=0;i<n;i++)dist[i]=mask[i]?1e6:0;
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=y*w+x;if(mask[i])dist[i]=Math.min(dist[i],dist[i-1]+1,dist[i-w]+1,dist[i-w-1]+diag,dist[i-w+1]+diag);
 }
 for(let y=h-2;y>0;y--)for(let x=w-2;x>0;x--){
  const i=y*w+x;if(mask[i])dist[i]=Math.min(dist[i],dist[i+1]+1,dist[i+w]+1,dist[i+w+1]+diag,dist[i+w-1]+diag);
 }
 // Zhang-Suen topology-preserving thinning, bounded work.
 const skeleton=mask.slice(),offsets=[-w,-w+1,1,w+1,w,w-1,-1,-w-1];
 const eraseTable=[new Uint8Array(256),new Uint8Array(256)];
 for(let bits=0;bits<256;bits++){
  const p=Array.from({length:8},(_,j)=>(bits>>j)&1),sum=p.reduce((a,b)=>a+b,0);if(sum<2||sum>6)continue;
  let transitions=0;for(let j=0;j<8;j++)if(!p[j]&&p[(j+1)%8])transitions++;
  if(transitions!==1)continue;
  if(!(p[0]*p[2]*p[4]||p[2]*p[4]*p[6]))eraseTable[0][bits]=1;
  if(!(p[0]*p[2]*p[6]||p[0]*p[4]*p[6]))eraseTable[1][bits]=1;
 }
 const erase=new Int32Array(n);
 let stable=false;
 for(let pass=0;pass<128;pass++){
  let changed=0;
  for(let phase=0;phase<2;phase++){
   let count=0;const table=eraseTable[phase];
   for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x;if(!skeleton[i])continue;
    const bits=skeleton[i-w]|skeleton[i-w+1]<<1|skeleton[i+1]<<2|skeleton[i+w+1]<<3|skeleton[i+w]<<4|skeleton[i+w-1]<<5|skeleton[i-1]<<6|skeleton[i-w-1]<<7;
    if(table[bits])erase[count++]=i;
   }
   for(let j=0;j<count;j++)skeleton[erase[j]]=0;changed+=count;
  }
  if(!changed){stable=true;break;}
 }
 if(!stable)return null;
 // Propagate skeleton radius within the ink, never through holes.
 // Eight-neighbor BFS approximates a geodesic Voronoi assignment.
 const radius=new Float32Array(n),queue=new Int32Array(n);let head=0,tail=0;
 for(let i=0;i<n;i++)if(skeleton[i]){radius[i]=Math.max(.5,dist[i]-.5)/scale;queue[tail++]=i;}
 const skeletonCount=tail;if(!tail)return null;
 while(head<tail){
  const i=queue[head++];
  for(const o of offsets){const j=i+o;if(mask[j]&&!radius[j]){radius[j]=radius[i];queue[tail++]=j;}}
 }
 let minRadius=Infinity,maxRadius=0;
 for(let i=0;i<n;i++)if(skeleton[i]){minRadius=Math.min(minRadius,radius[i]);maxRadius=Math.max(maxRadius,radius[i]);}
 function sample(p){
  const gx=(p.x-x0)*scale-.5,gy=(p.y-y0)*scale-.5,ix=Math.floor(gx),iy=Math.floor(gy);
  let sum=0,weight=0;
  for(let v=-1;v<=2;v++)for(let u=-1;u<=2;u++){
   const x=ix+u,y=iy+v;if(x<0||x>=w||y<0||y>=h)continue;
   const rad=radius[y*w+x];if(!rad)continue;
   const k=Math.max(0,2-Math.abs(x-gx))*Math.max(0,2-Math.abs(y-gy));sum+=rad*k;weight+=k;
  }
  return weight?sum/weight:0;
 }
 // Trace each degree-two chain independently, including closed loops.
 // Remove diagonal shortcuts when a cardinal connection already exists.
 let paths=null;
 if(branches){
  const ids=Array.from(queue.subarray(0,skeletonCount)),adj=new Map();
  for(const i of ids){
   const near=[];
   for(const o of offsets){
    const j=i+o;if(!skeleton[j])continue;
    if(Math.abs(o)!==1&&Math.abs(o)!==w){
     const dx=o===-w+1||o===w+1?1:-1,dy=o<0?-w:w;
     if(skeleton[i+dx]||skeleton[i+dy])continue;
    }
    near.push(j);
   }
   adj.set(i,near);
  }
  const visited=new Set(),edge=(i,j)=>i<j?i+":"+j:j+":"+i;
  const trace=(i,j)=>{
   const path=[i];let a=i,b=j;
   while(!visited.has(edge(a,b))){
    visited.add(edge(a,b));path.push(b);
    if(b===i||adj.get(b).length!==2)break;
    const c=adj.get(b).find(v=>v!==a);a=b;b=c;
   }
   return path;
  };
  const chains=[];
  for(const i of ids)if(adj.get(i).length!==2)for(const j of adj.get(i))if(!visited.has(edge(i,j)))chains.push(trace(i,j));
  for(const i of ids)for(const j of adj.get(i))if(!visited.has(edge(i,j)))chains.push(trace(i,j));
  paths=chains.filter(p=>p.length>=2).map(p=>({closed:p[0]===p.at(-1),startJunction:adj.get(p[0]).length>2,endJunction:adj.get(p.at(-1)).length>2,points:p.map(i=>({x:x0+(i%w+.5)/scale,y:y0+(Math.floor(i/w)+.5)/scale,radius:Math.max(.5,dist[i]-.5)/scale}))}));
 }
 return {sample,skeletonCount,minRadius,maxRadius,scale,gridWidth:w,gridHeight:h,paths};
}
const api=Object.freeze({analyze});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DCenterline=api;
})(globalThis);
