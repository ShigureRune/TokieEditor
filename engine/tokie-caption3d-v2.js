/* Caption3D V2 phase 3: explicit solid mesh and inward bevel, no texture-dependent silhouette. */
(function(root){
"use strict";
function signedArea(ring){
 let a=0;for(let i=0,j=ring.length-1;i<ring.length;j=i++)a+=ring[j].x*ring[i].y-ring[i].x*ring[j].y;return a/2;
}
// Phase 1: common, immutable outline source in project-pixel coordinates.
// Preserve sample order, winding and the original geometry algorithms.
// Native quadratic control points are optional; raster samples are not
// misrepresented as recovered Bezier curves.
function createOutlineDocument(regions,source="unknown",nativeRings=null){
 if(!Array.isArray(regions)||!regions.length)throw Error("3D字幕: 輪郭がありません");
 const copyRing=(ring,native=false)=>{
  if(!Array.isArray(ring)||ring.length<(native?1:3))throw Error("3D字幕: 不正な輪郭");
  return Object.freeze(ring.map(p=>{
   if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error("3D字幕: 不正な座標");
   return Object.freeze(native?{x:p.x,y:p.y,on:!!p.on}:{x:p.x,y:p.y});
  }));
 };
 const canonical=Object.freeze(regions.map(r=>Object.freeze({outer:copyRing(r.outer),holes:Object.freeze((r.holes||[]).map(h=>copyRing(h)))})));
 const native=nativeRings?Object.freeze(canonical.map((r,i)=>{
  const n=nativeRings[i];
  if(!n||n.holes?.length!==r.holes.length)throw Error("3D字幕: ベクター輪郭の対応不一致");
  return Object.freeze({outer:copyRing(n.outer,true),holes:Object.freeze(n.holes.map(h=>copyRing(h,true)))});
 })):null;
 return Object.freeze({schema:"tokie-caption-outline/1",source,coordinateSpace:"project-px-y-up",regions:canonical,nativeRings:native,bounds:Object.freeze(outlineBounds(canonical)),pointCount:canonical.reduce((n,r)=>n+r.outer.length+r.holes.reduce((a,h)=>a+h.length,0),0),holeCount:canonical.reduce((n,r)=>n+r.holes.length,0)});
}
// Graph description is derived on demand (debug or future optimizers), not
// allocated for every frame. Corners are candidates, not yet constraints.
function describeOutline(doc){
 if(doc?.schema!=="tokie-caption-outline/1")throw Error("3D字幕: 不正な輪郭形式");
 const describe=(points,native,role)=>{
  const segments=[],corners=[];
  for(let i=0;i<points.length;i++){
   const a=points[(i+points.length-1)%points.length],b=points[i],c=points[(i+1)%points.length];
   const u=b.x-a.x,v=b.y-a.y,w=c.x-b.x,h=c.y-b.y,len=Math.hypot(u,v)*Math.hypot(w,h);
   segments.push({from:i,to:(i+1)%points.length,type:"sample-edge"});
   if(len>0){const angle=Math.acos(Math.max(-1,Math.min(1,(u*w+v*h)/len)))*180/Math.PI;if(angle>=30)corners.push({index:i,turnDegrees:angle});}
  }
  return {role,points,segments,corners,curves:native?{type:"truetype-quadratic-ring",controlPoints:native}:null};
 };
 return {schema:doc.schema,source:doc.source,coordinateSpace:doc.coordinateSpace,bounds:doc.bounds,pointCount:doc.pointCount,holeCount:doc.holeCount,regions:doc.regions.map((r,i)=>({outer:describe(r.outer,doc.nativeRings?.[i]?.outer,"outer"),holes:r.holes.map((h,j)=>describe(h,doc.nativeRings?.[i]?.holes[j],"hole"))}))};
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
// Estimate a local inset budget by ray-casting along each vertex's inward
// miter against nonincident edges. The final swept-boundary and cap checks
// remain authoritative. Bound quadratic work for complex captions.
function localInsetWidths(rings,requested,T,limit=360){
 const count=rings.reduce((n,r)=>n+r.length,0);if(count>limit)return null;
 const edges=rings.flatMap((r,ri)=>r.map((a,i)=>({a,b:r[(i+1)%r.length],ri,i,j:(i+1)%r.length})));
 return rings.map((r,ri)=>{
  const unit=insetRing(r,1,T);
  return r.map((p,i)=>{
   const dx=unit[i].x-p.x,dy=unit[i].y-p.y;
   if(Math.hypot(dx,dy)<1e-9)return 0;
   let budget=requested;
   for(const e of edges){
    if(e.ri===ri&&(e.i===i||e.j===i))continue;
    const ex=e.b.x-e.a.x,ey=e.b.y-e.a.y,den=dx*ey-dy*ex;
    if(Math.abs(den)<1e-10)continue;
    const qx=e.a.x-p.x,qy=e.a.y-p.y,at=(qx*ey-qy*ex)/den,u=(qx*dy-qy*dx)/den;
    if(at>1e-7&&u>=-1e-8&&u<=1+1e-8)budget=Math.min(budget,at*.45);
   }
   return budget;
  });
 });
}
// A short edge can collapse even if the nearest nonincident edge is far
// away. Limit the closing component of each endpoint's displacement, not
// the whole connected region. The swept-boundary validator still decides.
function edgeLimitedInsets(rings,requested,T){
 const budgets=localInsetWidths(rings,requested,T,900);if(!budgets)return null;
 const directions=rings.map(r=>insetRing(r,1,T).map((q,i)=>({x:q.x-r[i].x,y:q.y-r[i].y})));
 const widths=budgets.map(r=>r.map(w=>Math.max(0,w)));
 for(let ri=0;ri<rings.length;ri++){
  const ring=rings[ri],d=directions[ri],w=widths[ri];
  for(let i=0;i<ring.length;i++){
   const j=(i+1)%ring.length,ex=ring[j].x-ring[i].x,ey=ring[j].y-ring[i].y,len=Math.hypot(ex,ey);
   if(len<1e-9)return null;
   const a=(d[i].x*ex+d[i].y*ey)/len,b=-(d[j].x*ex+d[j].y*ey)/len;
   if(a>1e-9)w[i]=Math.min(w[i],len*.42/a);
   if(b>1e-9)w[j]=Math.min(w[j],len*.42/b);
  }
 }
 return {directions,widths};
}
function widthStats(rings,widths){
 let perimeter=0,sum=0,covered=0;
 for(let ri=0;ri<rings.length;ri++)for(let i=0;i<rings[ri].length;i++){
  const j=(i+1)%rings[ri].length,a=rings[ri][i],b=rings[ri][j],len=Math.hypot(b.x-a.x,b.y-a.y),u=widths[ri][i],v=widths[ri][j],lo=Math.min(u,v),hi=Math.max(u,v);
  perimeter+=len;sum+=len*(u+v)/2;
  covered+=len*(lo>=.25?1:hi<=.25?0:(hi-.25)/(hi-lo));
 }
 return {perimeter,meanWidth:perimeter?sum/perimeter:0,edgeCoverage:perimeter?covered/perimeter:0};
}
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
// Check that non-neighbour boundary edges cannot cross during the offset.
// Use swept AABBs, then exact candidate times (orientation roots) and the
// intervals between them. Bound the work for pathological long captions.
function boundariesSafe(original,target){
 const edges=[];let work=0;
 for(let r=0;r<original.length;r++){
  const a=original[r],b=target[r];
  for(let i=0;i<a.length;i++){
   const j=(i+1)%a.length,p=[a[i],a[j],b[i],b[j]];
   // An adjacent edge must not collapse during the sweep either.
   const x=a[j].x-a[i].x,y=a[j].y-a[i].y,dx=b[j].x-b[i].x-x,dy=b[j].y-b[i].y-y;
   const motion=dx*dx+dy*dy,t=motion?Math.max(0,Math.min(1,-(x*dx+y*dy)/motion)):0;
   if(Math.hypot(x+t*dx,y+t*dy)<1e-8)return false;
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
// Remove tiny convex material corners before offsetting. The tolerance is
// in project pixels, independent of bevel settings and raster resolution.
// Removing a left-turn vertex cuts material rather than adding it.
function cleanMicroEdges(rings){
 const count=rings.reduce((sum,r)=>sum+r.length,0);
 if(count>1200)return rings;
 const distance=(p,a,b)=>{
  const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy;
  const t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l)):0;
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
 };
 const contains=(ring,p)=>{
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const a=ring[i],b=ring[j];
   if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }return inside;
 };
 const cleaned=rings.map(original=>{
  const ring=original.slice(),area=signedArea(original);
  for(let pass=0;pass<4;pass++){
   let changed=false;
   for(let i=0;i<ring.length&&ring.length>3;i++){
    const a=ring[(i+ring.length-1)%ring.length],b=ring[i],c=ring[(i+1)%ring.length];
    if(cross(a,b,c)<=1e-10||Math.min(Math.hypot(a.x-b.x,a.y-b.y),Math.hypot(c.x-b.x,c.y-b.y))>1.25||distance(b,a,c)>.4)continue;
    ring.splice(i,1);i--;changed=true;
   }
   if(!changed)break;
  }
  if(ring.length===original.length)return original;
  const after=signedArea(ring);
  if(after*area<=0||Math.abs(after-area)>Math.abs(area)*.005)return original;
  const kept=new Set(ring);
  for(const p of original)if(!kept.has(p)){
   let nearest=Infinity;
   for(let i=0;i<ring.length;i++)nearest=Math.min(nearest,distance(p,ring[i],ring[(i+1)%ring.length]));
   if(nearest>.400001)return original;
  }
  return ring;
 });
 if(cleaned.every((r,i)=>r===rings[i]))return rings;
 if(!boundariesSafe(cleaned,cleaned))return rings;
 for(let i=1;i<cleaned.length;i++){
  if(!contains(cleaned[0],cleaned[i][0]))return rings;
  for(let j=1;j<i;j++)if(contains(cleaned[i],cleaned[j][0])||contains(cleaned[j],cleaned[i][0]))return rings;
 }
 return cleaned;
}
// Limited, bounds-checked TrueType glyf reader. Complex shaping, CFF,
// composites and variable fonts deliberately fall back to browser rasterization.
function parseTrueType(buffer){
 const v=new DataView(buffer instanceof ArrayBuffer?buffer:buffer.buffer,buffer instanceof ArrayBuffer?0:buffer.byteOffset,buffer instanceof ArrayBuffer?buffer.byteLength:buffer.byteLength);
 const u16=p=>v.getUint16(p),i16=p=>v.getInt16(p),u32=p=>v.getUint32(p);
 if(u32(0)!==0x00010000&&u32(0)!==0x74727565)throw Error("Unsupported sfnt");
 const count=u16(4),tables=new Map();if(count>256)throw Error("Too many tables");
 for(let i=0;i<count;i++){const p=12+i*16,tag=String.fromCharCode(...[0,1,2,3].map(k=>v.getUint8(p+k))),start=u32(p+8),len=u32(p+12);if(start+len>v.byteLength)throw Error("Invalid table");tables.set(tag,{start,len});}
 if(tables.has("fvar"))throw Error("Variable font");
 const get=(tag,min)=>{const t=tables.get(tag);if(!t||t.len<min)throw Error("Missing "+tag);return t;};
 const head=get("head",54),maxp=get("maxp",6),loca=get("loca",2),glyf=get("glyf",0),hhea=get("hhea",36),hmtx=get("hmtx",4),cmap=get("cmap",4);
 const units=u16(head.start+18),format=i16(head.start+50),num=u16(maxp.start+4),metrics=u16(hhea.start+34);
 if(!units||!num||![0,1].includes(format)||!metrics||metrics>num||loca.len<(num+1)*(format?4:2)||hmtx.len<metrics*4)throw Error("Invalid metrics");
 const cmapCount=u16(cmap.start+2);if(4+cmapCount*8>cmap.len)throw Error("Invalid cmap");
 const maps=[];
 for(let i=0;i<cmapCount;i++){const p=cmap.start+4+i*8,platform=u16(p),encoding=u16(p+2),offset=u32(p+4);if(platform!==0&&!(platform===3&&(encoding===1||encoding===10)))continue;if(offset+2>cmap.len)continue;const q=cmap.start+offset,fmt=u16(q);if(fmt===4&&offset+8<=cmap.len){const n=u16(q+2);if(n>=16&&offset+n<=cmap.len)maps.push({q,fmt,end:q+n});}else if(fmt===12&&offset+16<=cmap.len){const n=u32(q+4);if(n>=16&&offset+n<=cmap.len)maps.push({q,fmt,end:q+n});}}
 maps.sort((a,b)=>b.fmt-a.fmt);
 function glyphId(cp){
  for(const {q,fmt,end} of maps){
   if(fmt===12){const n=u32(q+12);if(q+16+n*12>end)continue;let l=0,r=n-1;while(l<=r){const m=(l+r)>>1,p=q+16+m*12,a=u32(p),b=u32(p+4);if(cp<a)r=m-1;else if(cp>b)l=m+1;else return u32(p+8)+cp-a;}}
   else if(cp<=65535){const n=u16(q+6)/2,ends=q+14,starts=ends+2*n+2,deltas=starts+2*n,ranges=deltas+2*n;if(!Number.isInteger(n)||ranges+2*n>end)continue;for(let i=0;i<n;i++){if(cp>u16(ends+2*i))continue;if(cp<u16(starts+2*i))break;const delta=i16(deltas+2*i),off=u16(ranges+2*i);if(!off)return (cp+delta)&65535;const p=ranges+2*i+off+2*(cp-u16(starts+2*i));if(p+2>end)break;const id=u16(p);return id?(id+delta)&65535:0;}}
  }return 0;
 }
 const advanceOf=id=>u16(hmtx.start+4*Math.min(id,metrics-1));
 function decode(id,settings,stack,budget){
  if(id<=0||id>=num||stack.has(id)||stack.size>=8||++budget.components>128)return null;
  const offset=i=>format?u32(loca.start+4*i):2*u16(loca.start+2*i);
  const a=offset(id),b=offset(id+1);
  if(b===a&&a<=glyf.len)return [];
  if(b<a||b>glyf.len||b-a<10)return null;
  let p=glyf.start+a;const end=glyf.start+b,n=i16(p);p+=10;
  if(n===0)return [];
  if(n<0){
   // Only unambiguous XY-positioned components. Point matching, shear,
   // rotations and unspecified scaled offsets retain the Canvas path.
   if(n!==-1||!settings.composite)return null;
   const read16=()=>{if(p+2>end)throw Error("Composite bounds");const q=u16(p);p+=2;return q;};
   const signed=q=>q>=32768?q-65536:q;
   const read8=()=>{if(p>=end)throw Error("Composite bounds");const q=v.getUint8(p++);return q>=128?q-256:q;};
   const nextStack=new Set(stack);nextStack.add(id);
   const rings=[];let flags=0;
   do{
    flags=read16();const child=read16();
    if(!(flags&2)||(flags&128)||(flags&0x1800)===0x1800||(flags&8&&flags&64))return null;
    let dx=flags&1?signed(read16()):read8(),dy=flags&1?signed(read16()):read8(),sx=1,sy=1;
    if(flags&8)sx=sy=signed(read16())/16384;
    else if(flags&64){sx=signed(read16())/16384;sy=signed(read16())/16384;}
    if(!(sx>0&&sy>0)||((sx!==1||sy!==1)&&(dx||dy)&&!(flags&0x1800)))return null;
    if(flags&0x800){dx*=sx;dy*=sy;}
    const parts=decode(child,settings,nextStack,budget);if(!parts)return null;
    for(const ring of parts)rings.push(ring.map(q=>({x:q.x*sx+dx,y:q.y*sy+dy,on:q.on})));
   }while(flags&32);
   if(flags&256){const length=read16();if(p+length>end)return null;}
   return rings;
  }
  if(n>2048)return null;
  const read8=()=>{if(p>=end)throw Error("Glyph bounds");return v.getUint8(p++);},read16=()=>{if(p+2>end)throw Error("Glyph bounds");const x=u16(p);p+=2;return x;};
  const ends=Array.from({length:n},read16),total=ends.at(-1)+1;if(total>32768||(budget.points+=total)>32768||ends.some((x,i)=>i>0&&x<=ends[i-1]))return null;
  const instructions=read16();p+=instructions;if(p>end)return null;
  const flags=[];while(flags.length<total){const flag=read8();flags.push(flag);if(flag&8){const repeat=read8();if(flags.length+repeat>total)return null;for(let i=0;i<repeat;i++)flags.push(flag);}}
  const coord=(short,same)=>{let x=0;return flags.map(flag=>{if(flag&short)x+=(flag&same?1:-1)*read8();else if(!(flag&same)){const q=read16();x+=q>=32768?q-65536:q;}return x;});};
  const xs=coord(2,16),ys=coord(4,32),rings=[];let begin=0;
  for(const last of ends){const ring=[];for(let i=begin;i<=last;i++)ring.push({x:xs[i],y:ys[i],on:!!(flags[i]&1)});rings.push(ring);begin=last+1;}
  return rings;
 }
 function glyph(cp,settings={}){
  const id=glyphId(cp);if(!id||id>=num)return null;
  try{const rings=decode(id,settings,new Set(),{components:0,points:0});
   if(!rings||(!rings.length&&!settings.empty))return null;
   return {rings,advance:advanceOf(id),units};
  }catch{return null;}
 }
 return {glyph};
}
function flattenQuadraticRing(ring,tolerance,limit=18000){
 if(!ring.length)return [];
 const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,on:true});
 const first=ring[0],last=ring.at(-1),start=first.on?first:last.on?last:mid(last,first),points=[{x:start.x,y:start.y}];
 let current=start,i=first.on?1:0,remaining=first.on||last.on?ring.length-1:ring.length;
 function append(p){const a=points.at(-1);if(a.x!==p.x||a.y!==p.y){if(points.length>=limit)throw Error("Outline vertex limit");points.push({x:p.x,y:p.y});}}
 function curve(a,b,c,depth=0){
  if(depth>=12||Math.hypot(a.x-2*b.x+c.x,a.y-2*b.y+c.y)/4<=tolerance){append(c);return;}
  const ab=mid(a,b),bc=mid(b,c),m=mid(ab,bc);curve(a,ab,m,depth+1);curve(m,bc,c,depth+1);
 }
 while(remaining>0){const p=ring[i%ring.length];if(p.on){append(p);current=p;i++;remaining--;}else{const next=remaining>1?ring[(i+1)%ring.length]:start,end=next.on?next:mid(p,next);curve(current,p,end);current=end;i++;remaining--;if(next.on&&remaining>0){i++;remaining--;}}}
 if(points.length>1&&points[0].x===points.at(-1).x&&points[0].y===points.at(-1).y)points.pop();
 return points;
}
const fontSources=new Map();
function registerFont(alias,buffer){try{fontSources.set(alias,parseTrueType(buffer));}catch{fontSources.delete(alias);}}
function unregisterFont(alias){fontSources.delete(alias);}
// Only simple horizontal runs with independently measurable glyph advances.
// Pair measurements permit ordinary kerning but not arbitrary shaping.
function layoutVectorRun(chars,glyphs,scale,measure){
 if(chars.length!==glyphs.length||!chars.length||!(scale>0)||typeof measure!=="function")return null;
 const width=s=>{const m=measure(s);return typeof m==="number"?m:m?.width;};
 const positions=[];let prefix="",previous=0,previousWidth=0;
 for(let i=0;i<chars.length;i++){
  const single=width(chars[i]),advance=glyphs[i].advance*scale;
  if(!Number.isFinite(single)||Math.abs(single-advance)>.15||advance<=0)return null;
  prefix+=chars[i];const full=width(prefix),delta=full-previous-single;
  if(!Number.isFinite(full)||full<=previous||Math.abs(delta)>Math.min(advance,previousWidth||advance)*.25+.15)return null;
  if(i){const pair=width(chars[i-1]+chars[i]),kern=pair-previousWidth-single;if(!Number.isFinite(pair)||Math.abs(kern-delta)>.2)return null;}
  else if(Math.abs(delta)>.15)return null;
  positions.push((full-single)/scale);previous=full;previousWidth=single;
 }
 return {positions,total:previous/scale};
}
function vectorRegions(T,spec,layout,contours,offsetX,offsetY,settings={}){
 // Preserve the legacy single-glyph path. Multi-glyph runs can additionally
 // decode safe composite outlines and whitespace, with strict Canvas checks.
 const chars=Array.from(spec.text),font=fontSources.get(spec.vectorFont),multi=chars.length>1;
 if(!font||!chars.length||/\p{Mark}/u.test(spec.text))return null;
 if(multi&&(!settings.multi||typeof settings.measure!=="function"||chars.length>64||!chars.every(c=>/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{P}A-Za-z0-9 \u3000]$/u.test(c))))return null;
 try{
  const cache=new Map(),glyphs=chars.map(c=>{
   if(!cache.has(c))cache.set(c,font.glyph(c.codePointAt(0),{composite:multi,empty:multi&&/^[ \u3000]$/.test(c)}));
   return cache.get(c);
  });if(glyphs.some(g=>!g))return null;
  const scale=spec.size/glyphs[0].units;if(!Number.isFinite(scale)||scale<=0||glyphs.some(g=>g.units!==glyphs[0].units))return null;
  const run=multi?layoutVectorRun(chars,glyphs,scale,settings.measure):{positions:[0],total:glyphs[0].advance};
  if(!run)return null;
  let remaining=18000;const loops=[],native=[];
  for(let i=0;i<glyphs.length;i++){
   const glyph=glyphs[i],pen=run.positions[i];
   for(const ring of glyph.rings){
    const points=flattenQuadraticRing(ring,Math.max(.01,.18/scale),remaining);remaining-=points.length;
    if(remaining<=0||points.length<3)return null;
    const shift=p=>({x:p.x+pen,y:p.y});
    const shifted=points.map(shift);
    loops.push({points:shifted,area:signedArea(shifted)});
    native.push(ring.map(p=>({...shift(p),on:p.on})));
   }
  }
  if(!loops.length||loops.some(l=>Math.abs(l.area)<1e-8)||!boundariesSafe(loops.map(l=>l.points),loops.map(l=>l.points)))return null;
  const rows=contours.nestLoops(loops);
  if(rows.some(r=>r.parent&&Math.sign(r.area)===Math.sign(r.parent.area)))return null;
  const project=p=>({x:offsetX+(p.x-run.total/2)*scale,y:offsetY+layout.height/2-layout.y+p.y*scale});
  const points=r=>r.points.map(project),controls=r=>native[r.index].map(p=>({...project(p),on:p.on}));
  const outer=rows.filter(r=>r.depth%2===0);
  const regions=outer.map(r=>({outer:points(r),holes:rows.filter(h=>h.parent===r).map(points)}));
  if(settings.capture)settings.capture(outer.map(r=>({outer:controls(r),holes:rows.filter(h=>h.parent===r).map(controls)})));
  return regions;
 }catch{return null;}
}
// Average incident face normals at coincident vertices only within a crease
// angle. Use angle weights, preserve sharp glyph corners and planar caps.
function smoothNormals(g,crease=50){
 const p=g.attributes.position,n=g.attributes.normal,groups=new Map(),capEnd=g.groups[0].count,limit=Math.cos(crease*Math.PI/180),pos=p.array,norm=n.array;
 // Same corner-angle weighting and crease rule as V2, without temporary
 // vectors, array reductions or per-corner normal objects.
 const weights=new Float64Array(p.count-capEnd);
 for(let i=capEnd;i<p.count;i+=3)for(let j=0;j<3;j++){
  const index=i+j,k=index*3,u=(i+(j+1)%3)*3,v=(i+(j+2)%3)*3;
  const x=pos[k],y=pos[k+1],z=pos[k+2],ax=pos[u]-x,ay=pos[u+1]-y,az=pos[u+2]-z,bx=pos[v]-x,by=pos[v+1]-y,bz=pos[v+2]-z;
  const al=Math.hypot(ax,ay,az),bl=Math.hypot(bx,by,bz);
  const dot=al&&bl?(ax/al)*(bx/bl)+(ay/al)*(by/bl)+(az/al)*(bz/bl):0;
  weights[index-capEnd]=Math.acos(Math.max(-1,Math.min(1,dot)));
  const key=x+","+y+","+z;let group=groups.get(key);
  if(!group){group=[];groups.set(key,group);}group.push(index);
 }
 // Copy originals so averaging never reads a previously smoothed normal.
 const source=norm.slice(capEnd*3);
 for(const entries of groups.values()){
  if(entries.length>128)continue;
  for(const e of entries){
   const k=(e-capEnd)*3,ex=source[k],ey=source[k+1],ez=source[k+2];let x=0,y=0,z=0;
   for(const f of entries){
    const j=(f-capEnd)*3,fx=source[j],fy=source[j+1],fz=source[j+2];
    if(ex*fx+ey*fy+ez*fz<limit)continue;
    const w=weights[f-capEnd];x+=fx*w;y+=fy*w;z+=fz*w;
   }
   const l=Math.hypot(x,y,z);if(l>1e-10)n.setXYZ(e,x/l,y/l,z/l);
  }
 }
 n.needsUpdate=true;return g;
}
// Refine only long shared edges. Each pass marks at most one edge per face;
// both incident faces split together, preserving the closed mesh.
// Improve only shared interior diagonals in a strictly convex quad.
function improveTriangles(points,triangles,maxPasses=2){
 const key=(a,b)=>a<b?a+":"+b:b+":"+a;
 const quality=(a,b,c)=>{
  const p=points[a],q=points[b],r=points[c],area=cross(p,q,r);
  const len=(u,v)=>(u.x-v.x)**2+(u.y-v.y)**2;
  return area/(len(p,q)+len(q,r)+len(r,p)||1);
 };
 for(let pass=0;pass<maxPasses;pass++){
  const edges=new Map(),used=new Uint8Array(triangles.length),newEdges=new Set();
  for(let i=0;i<triangles.length;i++)for(let j=0;j<3;j++){
   const tri=triangles[i],a=tri[j],b=tri[(j+1)%3],c=tri[(j+2)%3],k=key(a,b);
   const e=edges.get(k);if(e)e.push({i,a,b,c});else edges.set(k,[{i,a,b,c}]);
  }
  let changed=0;
  for(const pair of edges.values()){
   if(pair.length!==2)continue;
   const [u,v]=pair,{a,b,c}=u,d=v.c,k=key(c,d);
   if(u.a!==v.b||u.b!==v.a||used[u.i]||used[v.i]||c===d||edges.has(k)||newEdges.has(k))continue;
   const q1=quality(c,d,b),q2=quality(d,c,a);
   if(cross(points[c],points[d],points[b])<=1e-10||cross(points[d],points[c],points[a])<=1e-10)continue;
   if(Math.min(q1,q2)<=Math.min(quality(a,b,c),quality(b,a,d))*1.08+1e-9)continue;
   triangles[u.i]=[c,d,b];triangles[v.i]=[d,c,a];used[u.i]=used[v.i]=1;newEdges.add(k);changed++;
  }
  if(!changed)break;
 }
 return triangles;
}
// Flat caps: remove only redundant collinear boundary samples and improve
// unconstrained interior diagonals. Never move a corner or split a wall edge.
function flatCollinearRings(rings){
 return rings.map(original=>{
  const ring=original.slice();
  for(let pass=0;pass<4;pass++){
   let changed=false;
   for(let i=0;i<ring.length&&ring.length>3;i++){
    const a=ring[(i+ring.length-1)%ring.length],b=ring[i],c=ring[(i+1)%ring.length];
    const u=b.x-a.x,v=b.y-a.y,w=c.x-b.x,h=c.y-b.y;
    const scale=Math.max(1,Math.hypot(u,v)*Math.hypot(w,h));
    if(u*w+v*h<0||Math.abs(u*h-v*w)>1e-12*scale)continue;
    ring.splice(i,1);i--;changed=true;
   }
   if(!changed)break;
  }
  const before=signedArea(original),after=signedArea(ring);
  return before*after>0&&Math.abs(after-before)<=Math.max(1e-9,Math.abs(before)*1e-10)?ring:original;
 });
}
// Select a sparse boundary graph before creating any cap triangles.
// Retain coordinate extrema, use a bounded chord error for curves, and
// reject topology changes. Original font/raster samples remain immutable.
function sparseFlatRing(ring,tolerance){
 if(ring.length<5)return ring;
 const n=ring.length,anchors=new Set([0]);
 for(const axis of ["x","y"]){
  let lo=0,hi=0;for(let i=1;i<n;i++){if(ring[i][axis]<ring[lo][axis])lo=i;if(ring[i][axis]>ring[hi][axis])hi=i;}
  anchors.add(lo);anchors.add(hi);
 }
 const sorted=[...anchors].sort((a,b)=>a-b),keep=new Set(sorted),closed=[...ring,ring[0]],stack=[];
 for(let i=0;i<sorted.length;i++)stack.push([sorted[i],sorted[i+1]??n]);
 let work=0;const tol2=tolerance*tolerance;
 while(stack.length){
  const [l,r]=stack.pop(),a=closed[l],b=closed[r],dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy;
  let far=-1,max=tol2;
  for(let i=l+1;i<r;i++){
   if(++work>150000)return ring;
   const p=closed[i],t=den?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/den)):0,d=(p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2;
   if(d>max){max=d;far=i;}
  }
  if(far>=0){keep.add(far);stack.push([l,far],[far,r]);}
 }
 const result=ring.filter((_,i)=>keep.has(i)),a=signedArea(ring),b=signedArea(result);
 return result.length>=3&&a*b>0&&Math.abs(a-b)<=Math.abs(a)*.01?result:ring;
}
function sparseFlatRings(rings){
 const contains=(ring,p)=>{let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;}return inside;};
 const count=rings.reduce((s,r)=>s+r.length,0);
 if(count>6000||rings.length>128)return {rings,tolerance:0};
 // Project-pixel tolerance, independent of extrusion and bevel sliders.
 for(const tolerance of [.45,.3,.15]){
  const candidate=flatCollinearRings(rings.map(r=>sparseFlatRing(r,tolerance)));
  if(candidate.reduce((s,r)=>s+r.length,0)>=count)continue;
  if(!boundariesSafe(candidate,candidate))continue;
  let valid=true;for(let i=1;i<candidate.length&&valid;i++){
   if(!contains(candidate[0],candidate[i][0]))valid=false;
   for(let j=1;j<i;j++)if(contains(candidate[i],candidate[j][0])||contains(candidate[j],candidate[i][0]))valid=false;
  }
  const before=rings.reduce((s,r)=>s+signedArea(r),0),after=candidate.reduce((s,r)=>s+signedArea(r),0);
  if(valid&&before>0&&Math.abs(after-before)<=before*.01)return {rings:candidate,tolerance};
 }
 return {rings,tolerance:0};
}
// Phase 2: restore straight chords before triangulation. Never relocate an
// existing corner. Test every discarded sample against its replacement edge;
// monotone projection also bounds the reverse distance along that chord.
function restoreFlatLines(ring,tolerance=.6){
 const n=ring.length;if(n<5||n>1600)return {ring,lines:[],maxError:0,protectedCount:0};
 const anchors=new Set([0]),closed=[...ring,ring[0]];
 for(const axis of ["x","y"]){
  let lo=0,hi=0;for(let i=1;i<n;i++){if(ring[i][axis]<ring[lo][axis])lo=i;if(ring[i][axis]>ring[hi][axis])hi=i;}
  anchors.add(lo);anchors.add(hi);
 }
 const turn=(a,b,c)=>{
  const u=b.x-a.x,v=b.y-a.y,w=c.x-b.x,h=c.y-b.y,len=Math.hypot(u,v)*Math.hypot(w,h);
  return len?Math.acos(Math.max(-1,Math.min(1,(u*w+v*h)/len))):0;
 };
 // Look past short raster steps but preserve distinct acute local features.
 function neighbor(i,dir,distance){
  let j=i,walked=0;
  for(let k=0;k<Math.min(n-1,32);k++){
   const next=(j+dir+n)%n,a=ring[j],b=ring[next],length=Math.hypot(b.x-a.x,b.y-a.y);
   if(length&&walked+length>=distance){const t=(distance-walked)/length;return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};}
   walked+=length;j=next;
  }
  return ring[j];
 }
 for(let i=0;i<n;i++){
  const a=ring[(i+n-1)%n],b=ring[i],c=ring[(i+1)%n];
  const short=Math.min(Math.hypot(a.x-b.x,a.y-b.y),Math.hypot(c.x-b.x,c.y-b.y));
  const wide=turn(neighbor(i,-1,2.5),b,neighbor(i,1,2.5));
  const local=turn(a,b,c);
  if(wide>=Math.PI/4||(short>=.7&&local>=Math.PI/3))anchors.add(i);
 }
 let work=0,aborted=false,maxError=0;const keep=new Set(anchors),lines=[];
 function chord(l,r){
  const a=closed[l],b=closed[r],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
  if(length<1e-9)return null;
  let last=0,error=0;
  for(let i=l+1;i<r;i++){
   if(++work>200000){aborted=true;return null;}
   const p=closed[i],u=((p.x-a.x)*dx+(p.y-a.y)*dy)/length;
   if(u<last-1e-8||u>length+1e-8)return null;
   last=u;const e=Math.abs(dx*(p.y-a.y)-dy*(p.x-a.x))/length;
   if(e>tolerance+1e-10)return null;error=Math.max(error,e);
  }
  return error;
 }
 const sorted=[...anchors].sort((a,b)=>a-b);
 for(let k=0;k<sorted.length&&!aborted;k++){
  let l=sorted[k];const end=sorted[k+1]??n;
  while(l<end&&!aborted){
   let r=end,error=null;
   while(r>l+1){error=chord(l,r);if(error!==null||aborted)break;r--;}
   if(aborted)break;
   if(r>l+1){lines.push({from:{x:closed[l].x,y:closed[l].y},to:{x:closed[r].x,y:closed[r].y},removed:r-l-1,maxError:error});maxError=Math.max(maxError,error);}
   keep.add(r%n);l=r;
  }
 }
 const result=ring.filter((_,i)=>keep.has(i)),a=signedArea(ring),b=signedArea(result);
 if(aborted||result.length<3||result.length>=n||a*b<=0||Math.abs(a-b)>Math.abs(a)*.01)return {ring,lines:[],maxError:0,protectedCount:anchors.size};
 return {ring:result,lines,maxError,protectedCount:anchors.size};
}
function flatContains(ring,p){
 let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
 }return inside;
}
function restoreFlatGraph(rings,legacy){
 const count=rs=>rs.reduce((s,r)=>s+r.length,0);
 if(count(rings)>2400||rings.length>128)return legacy;
 for(const tolerance of [.6,.45,.3]){
  const plans=rings.map(r=>restoreFlatLines(r,tolerance)),candidate=plans.map(p=>p.ring);
  if(count(candidate)>=count(legacy.rings)||!boundariesSafe(candidate,candidate))continue;
  let valid=true;
  for(let i=1;i<candidate.length&&valid;i++){
   if(!flatContains(candidate[0],candidate[i][0]))valid=false;
   for(let j=1;j<i;j++)if(flatContains(candidate[i],candidate[j][0])||flatContains(candidate[j],candidate[i][0]))valid=false;
  }
  const a=rings.reduce((s,r)=>s+signedArea(r),0),b=candidate.reduce((s,r)=>s+signedArea(r),0);
  if(valid&&a>0&&Math.abs(a-b)<=a*.01)return {rings:candidate,tolerance,lineFit:true,lines:plans.flatMap(p=>p.lines),maxError:Math.max(...plans.map(p=>p.maxError)),protectedCount:plans.reduce((s,p)=>s+p.protectedCount,0),legacyPoints:count(legacy.rings)};
 }
 return legacy;
}
// Avoid adding cross-region interactions: the new path is conservative for
// overlapping bounding boxes, including islands inside another region's hole.
function independentFlatRegions(regions){
 if(regions.length>256)return new Set();
 const boxes=regions.map(r=>outlineBounds([r])),ok=new Set(regions);
 for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
  const a=boxes[i],b=boxes[j];
  if(a.minX<=b.maxX&&a.maxX>=b.minX&&a.minY<=b.maxY&&a.maxY>=b.minY){ok.delete(regions[i]);ok.delete(regions[j]);}
 }
 return ok;
}
// Phase 3: adaptive sampling of the common outline, with a local curvature
// estimate in inverse project pixels. Source vertices are never relocated.
// Curvature is measured over an arc-length neighborhood to suppress raster
// stair-step noise; the original samples still define the chord error.
function adaptiveFlatCurve(ring,limit=.65){
 const n=ring.length,empty={ring,edges:[],maxError:0,protectedCount:0};
 if(n<8||n>1200||!Number.isFinite(limit)||limit<=0)return empty;
 const lengths=ring.map((p,i)=>Math.hypot(p.x-ring[(i+1)%n].x,p.y-ring[(i+1)%n].y));
 const perimeter=lengths.reduce((s,v)=>s+v,0),probe=Math.min(3,perimeter/16);
 if(probe<.2)return empty;
 const anchors=new Set([0]),closed=[...ring,ring[0]];
 for(const axis of ["x","y"]){
  let lo=0,hi=0;for(let i=1;i<n;i++){if(ring[i][axis]<ring[lo][axis])lo=i;if(ring[i][axis]>ring[hi][axis])hi=i;}
  anchors.add(lo);anchors.add(hi);
 }
 function sample(i,dir){
  let left=probe,j=i;
  for(let k=0;k<n-1;k++){
   const next=(j+dir+n)%n,a=ring[j],b=ring[next],l=lengths[dir>0?j:next];
   if(l>0&&left<=l){const t=left/l;return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};}
   left-=l;j=next;
  }return ring[j];
 }
 function angle(a,b,c){
  const u=b.x-a.x,v=b.y-a.y,w=c.x-b.x,h=c.y-b.y;
  return Math.atan2(u*h-v*w,u*w+v*h);
 }
 const kappa=new Float64Array(n),tolerances=new Float64Array(n);
 for(let i=0;i<n;i++){
  const a=ring[(i+n-1)%n],b=ring[i],c=ring[(i+1)%n];
  const local=Math.abs(angle(a,b,c)),wide=Math.abs(angle(sample(i,-1),b,sample(i,1)));
  kappa[i]=wide/probe;
  // Preserve distinct corners, not every tiny pixel staircase turn.
  if(wide>=Math.PI/4||(local>=Math.PI/3&&Math.min(lengths[(i+n-1)%n],lengths[i])>=.7))anchors.add(i);
  // Tight bends receive a smaller error budget than nearly straight spans.
  tolerances[i]=limit/(1+4*kappa[i]);
 }
 const sorted=[...anchors].sort((a,b)=>a-b),keep=new Set(anchors),edges=[];
 let work=0,maxError=0,aborted=false;
 function chord(l,r){
  const a=closed[l],b=closed[r],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  if(len<1e-9)return null;
  let prev=0,error=0,k=0;
  for(let i=l+1;i<r;i++){
   if(++work>160000){aborted=true;return null;}
   const p=closed[i],u=((p.x-a.x)*dx+(p.y-a.y)*dy)/len;
   if(u<prev-1e-8||u>len+1e-8)return null;
   prev=u;
   const e=Math.abs(dx*(p.y-a.y)-dy*(p.x-a.x))/len;
   if(e>tolerances[i%n]+1e-10)return null;
   error=Math.max(error,e);k=Math.max(k,kappa[i%n]);
  }
  return {error,curvature:k};
 }
 // Minimize the number of edges within each protected interval. Bound the
 // search and fall back to the previous algorithm if it is too expensive.
 for(let section=0;section<sorted.length;section++){
  const start=sorted[section],end=sorted[section+1]??n,m=end-start;
  const costs=new Float64Array(m+1).fill(Infinity),next=new Int32Array(m+1),meta=new Array(m+1);costs[m]=0;
  for(let l=end-1;l>=start;l--){
   const li=l-start;costs[li]=1+costs[li+1];next[li]=l+1;
   for(let r=end;r>l+1;r--){
    if(1+costs[r-start]>=costs[li])continue;
    const q=chord(l,r);if(aborted)return empty;
    if(q){costs[li]=1+costs[r-start];next[li]=r;meta[li]=q;if(costs[li]===1)break;}
   }
  }
  for(let l=start;l<end;){
   const r=next[l-start],q=meta[l-start];keep.add(r%n);
   if(q){edges.push({from:{x:closed[l].x,y:closed[l].y},to:{x:closed[r].x,y:closed[r].y},removed:r-l-1,maxError:q.error,curvature:q.curvature});maxError=Math.max(maxError,q.error);}
   l=r;
  }
 }
 const result=ring.filter((_,i)=>keep.has(i)),a=signedArea(ring),b=signedArea(result);
 if(result.length<3||result.length>=n||a*b<=0||Math.abs(a-b)>Math.abs(a)*.01)return empty;
 return {ring:result,edges,maxError,protectedCount:anchors.size};
}
function adaptiveCurveGraph(rings,previous){
 const count=rs=>rs.reduce((s,r)=>s+r.length,0),previousPoints=count(previous.rings);
 if(count(rings)>2400||rings.length>128)return previous;
 // Test each error ceiling independently: the area constraint can make
 // a more accurate candidate preferable to a coarser one.
 let best=previous;
 for(const tolerance of [.7,.5,.35,.25,.18]){
  const plans=rings.map(r=>adaptiveFlatCurve(r,tolerance)),candidate=plans.map(p=>p.ring);
  if(count(candidate)>=count(best.rings)||!boundariesSafe(candidate,candidate))continue;
  let valid=true;
  for(let i=1;i<candidate.length&&valid;i++){
   if(!flatContains(candidate[0],candidate[i][0]))valid=false;
   for(let j=1;j<i;j++)if(flatContains(candidate[i],candidate[j][0])||flatContains(candidate[j],candidate[i][0]))valid=false;
  }
  const a=rings.reduce((s,r)=>s+signedArea(r),0),b=candidate.reduce((s,r)=>s+signedArea(r),0);
  if(valid&&a>0&&Math.abs(a-b)<=a*.01)best={rings:candidate,tolerance,adaptiveCurves:true,curveEdges:plans.flatMap(p=>p.edges),curveMaxError:Math.max(...plans.map(p=>p.maxError)),protectedCount:plans.reduce((s,p)=>s+p.protectedCount,0),previousPoints};
 }
 return best;
}
function flatCapQuality(points,faces){
 let worst=1,sum=0,skinny=0,longest=0;
 for(const [i,j,k] of faces){
  const a=points[i],b=points[j],c=points[k],ab=(a.x-b.x)**2+(a.y-b.y)**2,bc=(b.x-c.x)**2+(b.y-c.y)**2,ca=(c.x-a.x)**2+(c.y-a.y)**2;
  const q=Math.min(1,2*Math.sqrt(3)*Math.abs(cross(a,b,c))/(ab+bc+ca||1));
  worst=Math.min(worst,q);sum+=q;if(q<.1)skinny++;longest=Math.max(longest,ab,bc,ca);
 }
 return {triangles:faces.length,skinny,minQuality:faces.length?worst:0,meanQuality:faces.length?sum/faces.length:0,longestEdge:Math.sqrt(longest)};
}
function flatCapValid(rings,points,faces){
 const key=(a,b)=>a<b?a+":"+b:b+":"+a,boundary=new Set(),edges=new Map();
 let offset=0,area=0;
 for(const ring of rings){for(let i=0;i<ring.length;i++)boundary.add(key(offset+i,offset+(i+1)%ring.length));offset+=ring.length;}
 for(const [a,b,c] of faces){
  if(a===b||b===c||c===a||!points[a]||!points[b]||!points[c])return false;
  const q=cross(points[a],points[b],points[c]);if(q<=1e-12)return false;area+=q/2;
  for(const [u,v] of [[a,b],[b,c],[c,a]]){
   const k=key(u,v),e=edges.get(k);if(e){if(e.count!==1||e.u!==v||e.v!==u)return false;e.count++;}else edges.set(k,{u,v,count:1});
  }
 }
 const expected=rings.reduce((s,r)=>s+signedArea(r),0);
 if(Math.abs(area-expected)>Math.max(1e-6,expected*1e-5))return false;
 for(const k of boundary)if(edges.get(k)?.count!==1)return false;
 for(const [k,e] of edges)if(e.count!==(boundary.has(k)?1:2))return false;
 return true;
}
function optimizeFlatCap(rings,seed){
 const points=rings.flat(),faces=seed.map(([a,b,c])=>cross(points[a],points[b],points[c])<0?[a,c,b]:[a,b,c]);
 const before=flatCapQuality(points,faces);
 if(!flatCapValid(rings,points,faces))return {faces:seed,before,after:before,optimized:false,reason:"seed-boundary"};
 // Work bound: fewer passes on complex captions; no added triangles.
 const maxPasses=Math.max(2,Math.min(24,Math.floor(48000/Math.max(1,faces.length))));
 const next=improveTriangles(points,faces.map(f=>f.slice()),maxPasses),after=flatCapQuality(points,next);
 // Accept only when the global metrics are not worse; topology is rechecked.
 if(after.skinny>before.skinny||after.minQuality+1e-10<before.minQuality||after.meanQuality+1e-10<before.meanQuality||!flatCapValid(rings,points,next))return {faces:seed,before,after:before,optimized:false,reason:"quality-or-boundary"};
 return {faces:next,before,after,optimized:true,reason:"quality-flip"};
}
function refineCenterline(points,triangles,maxTriangles,target){
 const key=(a,b)=>a<b?a+":"+b:b+":"+a;
 for(let pass=0;pass<16&&triangles.length<maxTriangles;pass++){
  const edges=new Map();
  for(let i=0;i<triangles.length;i++){
   const tri=triangles[i];
   for(let j=0;j<3;j++){
    const a=tri[j],b=tri[(j+1)%3],k=key(a,b);let e=edges.get(k);
    if(!e){const p=points[a],q=points[b];e={a,b,len:(p.x-q.x)**2+(p.y-q.y)**2,faces:[]};edges.set(k,e);}
    e.faces.push(i);
   }
  }
  const marks=new Map(),used=new Uint8Array(triangles.length);let remaining=maxTriangles-triangles.length;
  const candidates=[...edges.values()].filter(e=>e.len>target*target&&e.faces.length<=2).sort((a,b)=>b.len-a.len);
  for(const e of candidates){
   if(e.faces.length>remaining||e.faces.some(i=>used[i]))continue;
   const p=points[e.a],q=points[e.b],m=points.length;points.push({x:(p.x+q.x)/2,y:(p.y+q.y)/2});
   marks.set(key(e.a,e.b),m);for(const i of e.faces)used[i]=1;remaining-=e.faces.length;
   if(!remaining)break;
  }
  if(!marks.size)break;
  const next=[];
  for(let i=0;i<triangles.length;i++){
   const t=triangles[i];if(!used[i]){next.push(t);continue;}
   for(let j=0;j<3;j++){
    const a=t[j],b=t[(j+1)%3],c=t[(j+2)%3],m=marks.get(key(a,b));
    if(m!==undefined){next.push([a,m,c],[m,b,c]);break;}
   }
  }
  triangles=next;
 }
 return triangles;
}
// Alternative topology-independent bevel. Refine the original cap into a
// conforming triangle mesh and lift each vertex by distance to the boundary.
// No inward ring correspondence, so narrow features may meet at a ridge.
function distanceBevel(T,rings,faces,z,requested,thickness,centerline=null,cache=null,triangleBudget=4000){
 // The XY triangulation and boundary distances do not depend on extrusion
 // depth or bevel height. Keep one exact plan per immutable outline.
 let plan=cache?.plan;
 if(!plan||plan.requested!==requested||plan.centerline!==centerline||plan.triangleBudget!==triangleBudget){
 const points=rings.flat().map(p=>({x:p.x,y:p.y})),boundary=rings.flatMap(r=>r.map((a,i)=>({a,b:r[(i+1)%r.length]})));
 if(!faces.length||boundary.length>1200||faces.length>4000)return null;
 const edgeKey=(a,b)=>a<b?a+":"+b:b+":"+a;
 let triangles=[];
 for(const ids of faces){
  let [a,b,c]=ids;
  const o=cross(points[a],points[b],points[c]);if(Math.abs(o)<1e-10)continue;
  if(o<0)[b,c]=[c,b];
  const u=points[a],v=points[b],w=points[c],m=points.length;
  points.push({x:(u.x+v.x+w.x)/3,y:(u.y+v.y+w.y)/3});
  triangles.push([a,b,m],[b,c,m],[c,a,m]);
 }
 if(!triangles.length)return null;
 const length=(a,b)=>Math.hypot(points[a].x-points[b].x,points[a].y-points[b].y);
 const maxTriangles=Math.min(centerline?triangleBudget:24000,Math.floor(6000000/Math.max(1,boundary.length))*2);
 if(triangles.length>maxTriangles)return null;
 if(centerline){
  improveTriangles(points,triangles);
  triangles=refineCenterline(points,triangles,maxTriangles,Math.max(.75,requested/2.5));
  improveTriangles(points,triangles);
 }
 else for(let level=0;level<5&&triangles.length*4<=maxTriangles;level++){
  let longest=0;for(const [a,b,c] of triangles)longest=Math.max(longest,length(a,b),length(b,c),length(c,a));
  if(longest<=Math.max(.45,requested/3))break;
  const midpoints=new Map(),mid=(a,b)=>{
   const key=edgeKey(a,b);if(midpoints.has(key))return midpoints.get(key);
   const p=points[a],q=points[b],i=points.length;points.push({x:(p.x+q.x)/2,y:(p.y+q.y)/2});midpoints.set(key,i);return i;
  };
  const refined=[];
  for(const [a,b,c] of triangles){const u=mid(a,b),v=mid(b,c),w=mid(c,a);refined.push([a,u,w],[u,b,v],[w,v,c],[u,v,w]);}
  triangles=refined;
 }
 const edges=new Map(),add=(a,b,c)=>{
  const k=edgeKey(a,b),e=edges.get(k);if(e){e.count++;if(e.a===a)e.invalid=true;}else edges.set(k,{a,b,c,count:1});
 };
 for(const [a,b,c] of triangles){add(a,b,c);add(b,c,a);add(c,a,b);}
 if([...edges.values()].some(e=>e.count>2||e.invalid))return null;
 const rim=[...edges.values()].filter(e=>e.count===1),rimPoints=new Set(rim.flatMap(e=>[e.a,e.b]));
 if(!rim.length||points.length*boundary.length>9000000)return null;
 const segments=boundary.map(({a,b})=>{const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy;return {x:a.x,y:a.y,dx,dy,inv:l?1/l:0};});
 const distance=p=>{
  let best=Infinity;
  for(const e of segments){
   const x=p.x-e.x,y=p.y-e.y,t=Math.max(0,Math.min(1,(x*e.dx+y*e.dy)*e.inv)),u=x-t*e.dx,v=y-t*e.dy,d=u*u+v*v;
   if(d<best)best=d;
  }
  return Math.sqrt(best);
 };
 const distances=points.map((p,i)=>rimPoints.has(i)?0:distance(p));
 let reach=0;for(const d of distances)reach=Math.max(reach,d);
 const width=Math.min(requested,reach);if(width<.05)return null;
 let widths=points.map((p,i)=>centerline&&!rimPoints.has(i)?Math.max(.05,Math.min(width,(centerline.sample(p)||width)*.85)):width);
 const neighbors=Array.from({length:points.length},()=>[]);
 if(centerline){
  for(const e of edges.values()){neighbors[e.a].push(e.b);neighbors[e.b].push(e.a);}
  for(let pass=0;pass<2;pass++){
   const old=widths;
   widths=old.map((value,i)=>{
    if(rimPoints.has(i))return value;
    const near=neighbors[i].filter(j=>!rimPoints.has(j));
    if(!near.length)return value;
    const mean=near.reduce((sum,j)=>sum+old[j],0)/near.length;
    return Math.max(.05,Math.min(value*1.12,width,value*.65+mean*.35));
   });
  }
  // Keep the deepest vertex at full cap height even in a narrow region.
  const deepest=distances.indexOf(reach);widths[deepest]=Math.min(widths[deepest],reach);
 }
 plan={requested,centerline,triangleBudget,points,triangles,rim,rimPoints,neighbors,distances,widths,width};
 if(cache)cache.plan=plan;
 }
 const {points,triangles,rim,rimPoints,neighbors,distances,widths,width}=plan;
 const length=(a,b)=>Math.hypot(points[a].x-points[b].x,points[a].y-points[b].y);
 const flat=distances.map((d,i)=>d>=widths[i]-1e-8);
 let heights=distances.map((d,i)=>{const t=Math.min(1,d/widths[i]);return z-thickness+thickness*(centerline?Math.sin(t*Math.PI/2):Math.sqrt(Math.max(0,t*(2-t))));});
 let normals=null;
 if(centerline){
  // Smooth Z only. Keep the silhouette, holes, rim and flat cap fixed.
  const initial=heights.slice();
  for(let pass=0;pass<2;pass++){
   const old=heights;
   heights=old.map((value,i)=>{
    if(rimPoints.has(i)||flat[i]||!neighbors[i].length)return value;
    let sum=0,weight=0;
    for(const j of neighbors[i]){const w=1/Math.max(.05,length(i,j));sum+=w*old[j];weight+=w;}
    const next=value*.7+.3*sum/weight,limit=thickness*.12;
    return Math.max(z-thickness,initial[i]-limit,Math.min(z,initial[i]+limit,next));
   });
  }
  // One shared normal per surface vertex; area weighting reduces sliver
  // influence. Keep vertical wall normals separate and cap normals planar.
  normals=Array.from({length:points.length},()=>[0,0,0]);
  for(const [a,b,c] of triangles){
   const u=points[a],v=points[b],w=points[c],ax=v.x-u.x,ay=v.y-u.y,az=heights[b]-heights[a],bx=w.x-u.x,by=w.y-u.y,bz=heights[c]-heights[a];
   const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
   for(const i of [a,b,c]){normals[i][0]+=nx;normals[i][1]+=ny;normals[i][2]+=nz;}
  }
  const unit=n=>{const l=Math.hypot(...n);return l>1e-12?n.map(x=>x/l):[0,0,1];};
  normals=normals.map((n,i)=>flat[i]?[0,0,1]:unit(n));
  const old=normals;
  normals=old.map((n,i)=>{
   if(flat[i]||rimPoints.has(i)||!neighbors[i].length)return n;
   const sum=n.map(x=>x*2);let count=2;
   for(const j of neighbors[i]){const m=old[j];if(n[0]*m[0]+n[1]*m[1]+n[2]*m[2]<.5)continue;for(let k=0;k<3;k++)sum[k]+=m[k];count++;}
   return unit(sum.map(x=>x/count));
  });
 }
 const caps=[],walls=[],bevels=[],bevelNormals=[],put=(out,i,h)=>out.push(points[i].x,points[i].y,h);
 let area=0,bevelArea=0,perimeter=0,covered=0;
 for(const [a,b,c] of triangles){
  const ar=cross(points[a],points[b],points[c])/2;if(ar<=1e-12)return null;area+=ar;
  const cap=[a,b,c].every(i=>flat[i]),out=cap?caps:bevels;
  if(!cap)bevelArea+=ar;
  put(out,a,heights[a]);put(out,b,heights[b]);put(out,c,heights[c]);
  put(out,c,-heights[c]);put(out,b,-heights[b]);put(out,a,-heights[a]);
  if(!cap&&normals){for(const i of [a,b,c])bevelNormals.push(...normals[i]);for(const i of [c,b,a])bevelNormals.push(normals[i][0],normals[i][1],-normals[i][2]);}
 }
 const base=z-thickness;
 for(const {a,b,c} of rim){
  const len=length(a,b);perimeter+=len;if(distances[c]>=.25)covered+=len;
  put(walls,a,-base);put(walls,b,-base);put(walls,b,base);
  put(walls,a,-base);put(walls,b,base);put(walls,a,base);
 }
 const expected=rings.reduce((sum,r)=>sum+signedArea(r),0);
 if(Math.abs(area-expected)>Math.max(1e-5,expected*1e-5)||!bevels.length||!perimeter)return null;
 const meanWidth=bevelArea/perimeter;
 return {caps,walls,bevels,bevelNormals,width,meanWidth,perimeter,edgeCoverage:covered/perimeter,bevelArea,area,triangles:triangles.length};
}
function solidGeometry(T,regions,depth,options={}){
 if(!T?.ShapeUtils||!T?.BufferGeometry||!Number.isFinite(depth)||depth<=0||depth>256)throw Error("3D字幕V2: 不正な押し出し深さ");
 if(regions?.schema==="tokie-caption-outline/1")regions=regions.regions;
 if(!Array.isArray(regions)||!regions.length)throw Error("3D字幕V2: 輪郭がありません");
 const caps=[],walls=[],bevels=[],normalBlocks=[],z=depth/2,report=[],diagnostics=[];
 const debugRegions=options.captureDebug===true?[]:null;
 const requested=options.bevelEnabled?Math.max(0,Math.min(32,Number(options.bevelSize)||0)):0;
 const requestedDepth=Math.max(0,Math.min(z*.98,Number(options.bevelThickness)||0));
 const segments=Math.max(1,Math.min(12,Math.round(Number(options.bevelSegments)||1)));
 const lineEligible=(requested===0||requestedDepth===0)&&options.sparseFlat!==false&&(options.lineFit!==false||options.adaptiveCurves!==false)?independentFlatRegions(regions):null;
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
  const outer=ringOf(region.outer,true),holes=(region.holes||[]).map(h=>ringOf(h,false)),original=[outer,...holes];
  let rings=cleanMicroEdges(original);
  const flat=requested===0||requestedDepth===0,preFlatRings=rings;
  let flatGraph=null,flatBaseline=null,legacyFlatGraph=null,phase2Graph=null;
  if(flat){
   rings=flatCollinearRings(rings);flatBaseline=rings;
   legacyFlatGraph=options.sparseFlat!==false?sparseFlatRings(rings):{rings,tolerance:0};
   phase2Graph=lineEligible?.has(region)&&options.lineFit!==false?restoreFlatGraph(rings,legacyFlatGraph):legacyFlatGraph;
   flatGraph=lineEligible?.has(region)&&options.adaptiveCurves!==false?adaptiveCurveGraph(rings,phase2Graph):phase2Graph;
   rings=flatGraph.rings;
  }
  function capFaces(candidate){
   const pts=candidate.flat(),area=candidate.reduce((sum,r)=>sum+signedArea(r),0);
   if(area<=0)return null;
   // Only the final cap is triangulated. The original cap diagonals need
   // not survive the offset: all intermediate rings use boundary correspondence.
   const faces=T.ShapeUtils.triangulateShape(candidate[0],candidate.slice(1));
   const covered=faces.reduce((sum,[a,b,c])=>sum+Math.abs(cross(pts[a],pts[b],pts[c]))/2,0);
   return Math.abs(covered-area)<=Math.max(1e-6,area*1e-5)?faces:null;
  }
  let faces=capFaces(rings);
  if(flat&&flatGraph.tolerance>0){
   const valid=()=>{const pts=rings.flat(),oriented=faces?.map(([a,b,c])=>cross(pts[a],pts[b],pts[c])<0?[a,c,b]:[a,b,c]);return !!oriented&&flatCapValid(rings,pts,oriented);};
   if(flatGraph.adaptiveCurves&&!valid()){flatGraph=phase2Graph;rings=flatGraph.rings;faces=capFaces(rings);}
   if(flatGraph.lineFit&&!valid()){flatGraph=legacyFlatGraph;rings=flatGraph.rings;faces=capFaces(rings);}
   if(!valid()){rings=flatBaseline;flatGraph={rings,tolerance:0};faces=capFaces(rings);}
  }
  if(!faces&&flat){rings=preFlatRings;flatGraph={rings,tolerance:0};faces=capFaces(rings);}
  if(!faces&&rings!==original){rings=original;faces=capFaces(rings);}
  if(!faces)throw Error("3D字幕V2: 面の三角形分割に失敗");
  const originalFaces=faces;
  const debugRegion=debugRegions?{rings:rings.map(r=>r.map(({x,y})=>({x,y}))),paths:[],frames:[],points:[],triangles:[],patchVertices:[]}:null;
  if(debugRegion)debugRegions.push(debugRegion);
  // V5 owns the surface topology. Legacy engines are not evaluated unless
  // the sweep cannot produce a verified closed region within its budget.
  let sweepFailure=null;
  if(options.sweepBevel===true&&requested>0&&requestedDepth>0){
   const engine=typeof module==="object"&&module.exports?require("./tokie-caption3d-sweep.js"):root.TokieCaption3DSweep;
   const junction=typeof module==="object"&&module.exports?require("./tokie-caption3d-junction.js"):root.TokieCaption3DJunction;
   const cache=options.analysisCache,entry=cache?.get(region)||{};
   if(!Object.hasOwn(entry,"junctionFit"))entry.junctionFit=junction?.fitT(rings)||null;
   const localEnabled=options.localSweep!==false,gridEnabled=localEnabled&&options.junctionGrid!==false;
   const joint=!gridEnabled&&entry.junctionFit&&junction.captionSurface(entry.junctionFit,z,requested,requestedDepth);
   if(joint){
    if(cache&&(cache.has(region)||cache.size<12))cache.set(region,entry);
    normalBlocks.push({offset:bevels.length,normals:joint.bevelNormals});
    for(const q of joint.caps)caps.push(q);for(const q of joint.walls)walls.push(q);for(const q of joint.bevels)bevels.push(q);
    report.push({width:joint.meanWidth,maxWidth:joint.width,depth:requestedDepth});
    diagnostics.push({area:joint.area,vertices:rings.reduce((n,r)=>n+r.length,0),perimeter:joint.perimeter,meanWidth:joint.meanWidth,edgeCoverage:joint.edgeCoverage,triangles:joint.triangles,sweepBevel:true,octagonJunction:true,reason:"octagon-t-union-v5"});
    continue;
   }
   const budget=Math.max(512,Math.min(8000,Math.floor(24000/regions.length)));
   const sectionSpacing=Math.max(1,Math.min(4,Number(options.sectionSpacing)||1));
   const sweepKey=JSON.stringify([requested,segments,budget,localEnabled,gridEnabled,sectionSpacing]);
   if(entry.sweepKey!==sweepKey){
    entry.sweep=null;
    if(localEnabled){
     const analyzer=typeof module==="object"&&module.exports?require("./tokie-caption3d-centerline.js"):root.TokieCaption3DCenterline;
     const local=typeof module==="object"&&module.exports?require("./tokie-caption3d-local-sweep.js"):root.TokieCaption3DLocalSweep;
     if(!Object.hasOwn(entry,"localAnalysis"))entry.localAnalysis=analyzer?.analyze(rings,{branches:true})||null;
     if(entry.localAnalysis?.paths){
      entry.sweep=local?.plan(rings,originalFaces,entry.localAnalysis.paths,requested,segments,budget,{junctionGrid:gridEnabled,sectionSpacing})||null;
      if(!entry.sweep&&gridEnabled)entry.sweep=local?.plan(rings,originalFaces,entry.localAnalysis.paths,requested,segments,budget,{junctionGrid:false,sectionSpacing})||null;
     }
    }
    if(!entry.sweep)entry.sweep=engine?.plan(rings,requested,segments,budget)||null;
    entry.sweepKey=sweepKey;
    if(cache&&(cache.has(region)||cache.size<12))cache.set(region,entry);
   }
   const mesh=entry.sweep&&engine.surface(entry.sweep,z,requestedDepth);
   if(mesh&&mesh.bevels.length){
    if(debugRegion){
     const plan=entry.sweep;
     debugRegion.paths=(entry.localAnalysis?.paths||[]).map(path=>({closed:path.closed,points:path.points.map(({x,y,radius})=>({x,y,radius}))}));
     debugRegion.frames=(plan.localFrames||[]).map(({center,tangent,normal,start,end,controls})=>({center,tangent,normal,start,end,controls}));
     debugRegion.points=plan.points.map(({x,y})=>({x,y}));
     debugRegion.triangles=plan.triangles.map(t=>Array.from(t));
     debugRegion.patchVertices=Array.from(plan.patchVertices||[]);
     debugRegion.width=plan.width;
    }
    normalBlocks.push({offset:bevels.length,normals:mesh.bevelNormals});
    for(const v of mesh.caps)caps.push(v);for(const v of mesh.walls)walls.push(v);for(const v of mesh.bevels)bevels.push(v);
    report.push({width:Math.min(mesh.meanWidth,mesh.width),maxWidth:mesh.width,depth:requestedDepth});
    diagnostics.push({area:mesh.area,vertices:rings.reduce((n,r)=>n+r.length,0),perimeter:mesh.perimeter,meanWidth:mesh.meanWidth,edgeCoverage:mesh.edgeCoverage,triangles:mesh.triangles,sweepBevel:true,quads:mesh.quads,junctionPatches:mesh.patches,gridPatches:entry.sweep.gridPatches||0,cutoffPatches:entry.sweep.cutoffPatches||0,gridFallback:gridEnabled&&!entry.sweep.junctionGrid,sections:mesh.sections,sectionSpacing,localSections:entry.sweep.localFrames?.length||0,branchCount:entry.sweep.branchCount||0,axisFallback:localEnabled&&!entry.sweep.localFrames,reason:entry.sweep.localFrames?"local-tangent-sweep-v5":"section-sweep-v5"});
    continue;
   }
   sweepFailure="sweep-limit-or-invalid";
  }
  // V3 is opt-in and keeps V2 as a fallback when the analysis or mesh
  // exceeds bounds. Reuse the verified polygon, not a redrawn skeleton.
  let centerlineFailure=null;
  if(options.centerlineBevel===true&&requested>0&&requestedDepth>0){
   const analyzer=typeof module==="object"&&module.exports?require("./tokie-caption3d-centerline.js"):root.TokieCaption3DCenterline;
   // Scoped to one loaded caption; never share mutable outline data across
   // fonts or captions. Bound the number of retained analysis grids/plans.
   const cache=options.analysisCache;
   let entry=cache?.get(region);
   if(!entry||!Object.hasOwn(entry,"centerline")){
    entry={...entry,centerline:analyzer?.analyze(rings)??null};
    if(cache&&cache.size<12)cache.set(region,entry);
   }
   const centerline=entry.centerline;
   // Soft per-caption budget, preserving original boundary faces.
   const budget=Math.min(4000,Math.max(512,Math.floor(16000/regions.length),originalFaces.length*3));
   const mesh=centerline&&distanceBevel(T,rings,originalFaces,z,requested,requestedDepth,centerline,entry,budget);
   if(mesh){
    if(mesh.bevelNormals.length===mesh.bevels.length)normalBlocks.push({offset:bevels.length,normals:mesh.bevelNormals});
    for(const v of mesh.caps)caps.push(v);for(const v of mesh.walls)walls.push(v);for(const v of mesh.bevels)bevels.push(v);
    report.push({width:Math.min(mesh.meanWidth,mesh.width),maxWidth:mesh.width,depth:requestedDepth});
    const vertices=rings.reduce((n,r)=>n+r.length,0);
    diagnostics.push({area:mesh.area,vertices,removed:original.reduce((n,r)=>n+r.length,0)-vertices,perimeter:mesh.perimeter,meanWidth:mesh.meanWidth,edgeCoverage:mesh.edgeCoverage,centerlineBevel:true,skeletonCount:centerline.skeletonCount,minRadius:centerline.minRadius,maxRadius:centerline.maxRadius,analysisScale:centerline.scale,triangles:mesh.triangles,sweepFailure,reason:"centerline-v3"});
    continue;
   }
   centerlineFailure=centerline?"mesh-limit-or-invalid":"analysis-limit-or-invalid";
  }
  let width=0,maxWidth=0,thickness=0,inner=rings,selectedWidths=null,edgeLimited=false;
  if(requested>0&&requestedDepth>0){
   function fitCandidate(candidate){
    if(!candidate.every((r,i)=>signedArea(r)*signedArea(rings[i])>0))return null;
    if(!boundariesSafe(rings,candidate))return null;
    const faces=capFaces(candidate);
    return faces?{rings:candidate,faces}:null;
   }
   const fit=w=>fitCandidate(rings.map(r=>insetRing(r,w,T)));
   let upper=requested,lower=0,best=null;
   for(let w=requested,attempt=0;attempt<13&&w>=.01;attempt++,w/=2){
    const candidate=fit(w);
    if(candidate){lower=w;best=candidate;break;}
    upper=w;
   }
   if(best&&lower<upper){
    for(let step=0;step<6&&upper-lower>.01;step++){
     const mid=(upper+lower)/2,candidate=fit(mid);
     if(candidate){lower=mid;best=candidate;}else upper=mid;
    }
   }
   if(best){width=maxWidth=lower;thickness=requestedDepth;inner=best.rings;faces=best.faces;}
   if(lower<requested-.02){
    const local=localInsetWidths(rings,requested,T);
    if(local){
     const baseline=lower*.65,targets=local.map(r=>r.map(w=>Math.max(.01,w))),all=targets.flat();
     // Uniform shapes keep the proven uniform solution.
     if(Math.max(...all)-Math.min(...all)>.02&&Math.max(...all)>lower+.02){
      const directions=rings.map(r=>insetRing(r,1,T));
      for(const blend of [1,.5,.25,.125,.0625]){
       const widths=targets.map(r=>r.map(w=>baseline+(w-baseline)*blend)),values=widths.flat();
       if(Math.min(...values)<.01||Math.max(...values)<=lower+.02)continue;
       const candidate=rings.map((r,ri)=>r.map((p,i)=>new T.Vector2(p.x+(directions[ri][i].x-p.x)*widths[ri][i],p.y+(directions[ri][i].y-p.y)*widths[ri][i])));
       const fitted=fitCandidate(candidate);
       if(fitted){width=Math.min(...values);maxWidth=Math.max(...values);thickness=requestedDepth;inner=fitted.rings;faces=fitted.faces;selectedWidths=widths;break;}
      }
     }
    }
   }
  }
  // Only use this more expensive fallback when the old solver produces a
  // practically invisible bevel. Keep the existing solution if no gain.
  if(requested>=1&&requestedDepth>0&&maxWidth<Math.min(1,requested*.5)){
   const local=edgeLimitedInsets(rings,requested,T);
   if(local){
    const previous=widthStats(rings,selectedWidths||rings.map(r=>r.map(()=>width)));
    for(const factor of [1,.75,.5,.25,.125,.0625,.03125,.015625]){
     const widths=local.widths.map(r=>r.map(w=>w*factor)),values=widths.flat(),hi=Math.max(...values),lo=Math.min(...values);
     const stats=widthStats(rings,widths);
     if(hi<=maxWidth+.05||stats.meanWidth<=previous.meanWidth+.05||stats.edgeCoverage<previous.edgeCoverage)continue;
     const candidate=rings.map((r,ri)=>r.map((p,i)=>new T.Vector2(p.x+local.directions[ri][i].x*widths[ri][i],p.y+local.directions[ri][i].y*widths[ri][i])));
     if(!candidate.every((r,i)=>signedArea(r)*signedArea(rings[i])>0)||!boundariesSafe(rings,candidate))continue;
     const fitted=capFaces(candidate);if(!fitted)continue;
     width=lo;maxWidth=hi;thickness=requestedDepth;inner=candidate;faces=fitted;selectedWidths=widths;edgeLimited=true;break;
    }
   }
  }
  const stats=widthStats(rings,selectedWidths||rings.map(r=>r.map(()=>width)));
  // Preserve proven results; use the height-field only for poorly beveled
  // regions, and only when its projected bevel coverage improves.
  if(options.distanceBevel===true&&requested>=1&&requestedDepth>0&&(stats.meanWidth<Math.min(1.5,requested*.6)||stats.edgeCoverage<.8)){
   const alternative=distanceBevel(T,rings,originalFaces,z,requested,requestedDepth);
   const area=rings.reduce((n,r)=>n+signedArea(r),0),oldBevelArea=area-inner.reduce((n,r)=>n+signedArea(r),0);
   if(alternative&&alternative.bevelArea>Math.max(area*.05,oldBevelArea*1.15)&&alternative.meanWidth>stats.meanWidth+.05&&alternative.edgeCoverage>=stats.edgeCoverage){
    for(const v of alternative.caps)caps.push(v);for(const v of alternative.walls)walls.push(v);for(const v of alternative.bevels)bevels.push(v);
    report.push({width:Math.min(alternative.meanWidth,alternative.width),maxWidth:alternative.width,depth:requestedDepth});
    const vertices=rings.reduce((n,r)=>n+r.length,0);
    diagnostics.push({area,vertices,removed:original.reduce((n,r)=>n+r.length,0)-vertices,perimeter:alternative.perimeter,meanWidth:alternative.meanWidth,edgeCoverage:alternative.edgeCoverage,distanceBevel:true,centerlineFailure,bevelArea:alternative.bevelArea,triangles:alternative.triangles,reason:"distance-field"});
    continue;
   }
  }
  report.push({width,depth:thickness,...(maxWidth>width+.001?{maxWidth}:{})});
  const vertices=rings.reduce((n,r)=>n+r.length,0),removed=original.reduce((n,r)=>n+r.length,0)-vertices;
  diagnostics.push({area:rings.reduce((n,r)=>n+signedArea(r),0),vertices,removed,...stats,edgeLimited,centerlineFailure,localEligible:vertices<=900,reason:requested===0||requestedDepth===0?"disabled":maxWidth===0?"no-safe-inset":edgeLimited?"edge-local":maxWidth<requested-.01?vertices>360?"vertex-limit":"boundary-limit":width<requested-.01?"local-limit":"full"});
  if(flat){
   const plan=optimizeFlatCap(inner,faces);faces=plan.faces;
   const d=diagnostics.at(-1);d.flatCap={method:plan.reason,optimized:plan.optimized,collinearRemoved:Math.max(0,preFlatRings.reduce((s,r)=>s+r.length,0)-flatBaseline.reduce((s,r)=>s+r.length,0)),sparseRemoved:Math.max(0,flatBaseline.reduce((s,r)=>s+r.length,0)-rings.reduce((s,r)=>s+r.length,0)),boundaryPoints:rings.reduce((s,r)=>s+r.length,0),sparseTolerance:flatGraph.tolerance,lineFit:!!flatGraph.lineFit,lineFitRemoved:flatGraph.lineFit?flatGraph.legacyPoints-rings.reduce((s,r)=>s+r.length,0):0,lineFitSegments:flatGraph.lines?.length||0,lineFitMaxError:flatGraph.maxError||0,protectedCorners:flatGraph.protectedCount||0,adaptiveCurves:!!flatGraph.adaptiveCurves,curveRemoved:flatGraph.adaptiveCurves?flatGraph.previousPoints-rings.reduce((s,r)=>s+r.length,0):0,curveSegments:flatGraph.curveEdges?.length||0,curveMaxError:flatGraph.curveMaxError||0,before:plan.before,after:plan.after};
   if(debugRegion){debugRegion.points=inner.flat().map(({x,y})=>({x,y}));debugRegion.triangles=faces.map(f=>Array.from(f));debugRegion.restoredLines=flatGraph.lines||[];debugRegion.adaptiveEdges=flatGraph.curveEdges||[];}
  }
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
   if(!maxWidth)continue;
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
 g.computeVertexNormals();if(bevels.length)smoothNormals(g);
 for(const block of normalBlocks)g.attributes.normal.array.set(block.normals,caps.length+walls.length+block.offset);
 if(normalBlocks.length)g.attributes.normal.needsUpdate=true;
 g.computeBoundingBox();g.computeBoundingSphere();
 g.userData.caption3DVersion=options.sweepBevel===true?5:options.centerlineBevel===true?3:2;g.userData.extrusionDepth=depth;g.userData.bevelRegions=report;g.userData.bevelDiagnostics=diagnostics;
 if(debugRegions)g.userData.captionDebug=debugRegions.map((r,i)=>({...r,diagnostic:diagnostics[i]||null}));
 return g;
}
// Bounded RDP simplification in mask pixels. Keep a stable source outline
// independent of the bevel sliders, and retain original topology and area.
function simplifyRasterRing(points,tolerance=.75){
 if(points.length<5)return points;
 let split=1,max=0,work=0;
 const a=points[0];for(let i=1;i<points.length;i++){const d=(points[i].x-a.x)**2+(points[i].y-a.y)**2;if(d>max){max=d;split=i;}}
 if(!max)return points;
 const closed=[...points,a],keep=new Set([0,split,points.length]),stack=[[0,split],[split,points.length]],tol2=tolerance*tolerance;
 while(stack.length){
  const [l,r]=stack.pop(),a=closed[l],b=closed[r],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
  let far=-1,error=tol2;
  for(let i=l+1;i<r;i++){
   if(++work>250000)return points;
   const p=closed[i],t=len?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len)):0,d=(p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2;
   if(d>error){error=d;far=i;}
  }
  if(far>=0){keep.add(far);stack.push([l,far],[far,r]);}
 }
 const result=points.filter((_,i)=>keep.has(i));
 const before=signedArea(points),after=signedArea(result);
 return result.length>=3&&before*after>0&&Math.abs(after-before)<=Math.abs(before)*.03?result:points;
}
function simplifyRasterLoops(contours,loops){
 const clean=loops.map(loop=>{const points=simplifyRasterRing(loop.points);return {...loop,points,area:signedArea(points)};});
 const signature=rows=>rows.slice().sort((a,b)=>a.index-b.index).map(r=>[r.index,r.parent?.index??-1,r.depth]);
 if(JSON.stringify(signature(contours.nestLoops(clean)))!==JSON.stringify(signature(contours.nestLoops(loops))))return loops;
 const rings=clean.map(r=>r.points);
 return boundariesSafe(rings,rings)?clean:loops;
}
function regionsFromMask(contours,loops,width,height,scale,offsetX=0,offsetY=0){
 if(!Number.isFinite(scale)||scale<=0)throw Error("3D字幕V2: 不正な輪郭スケール");
 const rows=contours.nestLoops(loops);
 const points=row=>row.points.map(p=>({x:(p.x-width/2)/scale+offsetX,y:(height/2-p.y)/scale+offsetY}));
 return rows.filter(row=>row.depth%2===0).map(row=>({outer:points(row),holes:rows.filter(h=>h.parent===row&&h.depth===row.depth+1).map(points)}));
}
// Shared procedural studio reflection map. No external assets or requests.
const studioMaps=new WeakMap();
function acquireStudio(T){
 let entry=studioMaps.get(T);
 if(!entry){
  const w=256,h=128,data=new Uint8Array(w*h*4);
  const panels=[{x: .55,y:.65,z:.52,k:34,a:.90},{x:-.85,y:.36,z:.38,k:25,a:.82},{x:.15,y:.94,z:-.31,k:16,a:.70},{x:0,y:.15,z:-.99,k:38,a:.58}];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const phi=(x+.5)/w*2*Math.PI,theta=(y+.5)/h*Math.PI,dx=Math.cos(phi)*Math.sin(theta),dy=Math.cos(theta),dz=Math.sin(phi)*Math.sin(theta);
   let light=.09+.22*Math.max(0,dy)+.05*Math.max(0,-dy);
   for(const p of panels)light+=p.a*Math.exp(p.k*(Math.min(1,dx*p.x+dy*p.y+dz*p.z)-1));
   const i=(y*w+x)*4,value=Math.round(255*Math.min(1,light));
   data[i]=value;data[i+1]=value;data[i+2]=value;data[i+3]=255;
  }
  const texture=new T.DataTexture(data,w,h,T.RGBAFormat,T.UnsignedByteType);
  texture.mapping=T.EquirectangularReflectionMapping;texture.colorSpace=T.LinearSRGBColorSpace;texture.minFilter=T.LinearFilter;texture.magFilter=T.LinearFilter;texture.needsUpdate=true;
  entry={texture,refs:0};studioMaps.set(T,entry);
 }
 entry.refs++;let released=false;
 return {texture:entry.texture,dispose(){if(released)return;released=true;if(--entry.refs===0){entry.texture.dispose();studioMaps.delete(T);}}};
}
function createMaterials(T,settings={},debug=false){
 const studio=debug?null:acquireStudio(T),materials=debug?[0xffffff,0x9ba3af,0xd9e0e8].map(color=>new T.MeshBasicMaterial({color,side:T.FrontSide,toneMapped:false})):Array.from({length:3},()=>new T.MeshPhysicalMaterial({side:T.FrontSide,envMap:studio.texture,envMapIntensity:1.35,toneMapped:false}));
 let disposed=false;
 function update(p={}){
  if(debug||disposed)return;
  const num=(key,fallback,min,max)=>Number.isFinite(p[key])?Math.max(min,Math.min(max,p[key])):fallback;
  const pct=(key,fallback=0)=>num(key,fallback,0,100)/100;
  const colors=[p.color||"#ffffff",p.sideColor||p.color||"#ffffff",p.bevelColor||p.color||"#ffffff"];
  for(let i=0;i<materials.length;i++){
   const m=materials[i],before=[m.transparent,m.transmission>0,m.clearcoat>0,m.iridescence>0,m.anisotropy>0,m.dispersion>0].join(":");
   m.color.set(colors[i]);m.roughness=Math.max(.04,pct("roughness",75));m.metalness=pct("metallic");m.specularIntensity=pct("reflectivity",20);
   m.transmission=pct("transmission");m.ior=num("ior",1.5,1,2.333);m.thickness=num("thickness",1,0,256);
   m.clearcoat=pct("clearcoat");m.clearcoatRoughness=Math.max(.04,pct("clearcoatRoughness",20));
   m.anisotropy=num("anisotropy",0,0,1);m.iridescence=pct("iridescence");m.iridescenceIOR=num("iridescenceIor",1.3,1,2.333);
   const a=num("iridescenceThicknessMin",100,0,1000),b=num("iridescenceThicknessMax",400,0,1000);m.iridescenceThicknessRange=[Math.min(a,b),Math.max(a,b)];m.dispersion=pct("dispersion");
   m.emissive.set(p.emissionColor||"#ffffff");m.emissiveIntensity=pct("emission");m.opacity=pct("opacity",100);m.transparent=m.opacity<1;m.depthWrite=!m.transparent;
   // The closed mesh defines every silhouette; no alpha-cutout or displacement.
   m.alphaTest=0;
   const after=[m.transparent,m.transmission>0,m.clearcoat>0,m.iridescence>0,m.anisotropy>0,m.dispersion>0].join(":");if(before!==after)m.needsUpdate=true;
  }
 }
 update(settings);
 return {materials,update,setTimelineLighting(active){if(!debug&&!disposed)for(const m of materials)m.envMapIntensity=active ? .35 : 1.35;},dispose(){if(disposed)return;disposed=true;for(const m of materials)m.dispose();studio?.dispose();}};
}
// Decorative color maps are opaque; mesh triangles still determine the silhouette.
function outlineBounds(regions){
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const r of regions)for(const p of r.outer){minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);}
 if(!Number.isFinite(minX)||maxX<=minX||maxY<=minY)throw Error("Invalid caption bounds");
 return {minX,minY,maxX,maxY,width:maxX-minX,height:maxY-minY};
}
function assignUV(T,g,b){
 const p=g.attributes.position,uv=new Float32Array(p.count*2);
 for(let i=0;i<p.count;i++){uv[2*i]=(p.getX(i)-b.minX)/b.width;uv[2*i+1]=(p.getY(i)-b.minY)/b.height;}
 g.setAttribute("uv",new T.BufferAttribute(uv,2));
}
function createDecorations(T,regions,spec,model,patternFactory){
 const bounds=outlineBounds(regions),makeCanvas=()=>document.createElement("canvas");
 const rgba=(hex,a)=>{const v=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return "rgba("+v.join(",")+","+a+")";};
 const num=(v,def=0)=>Number.isFinite(v)?v:def;
 const pct=v=>Math.max(0,Math.min(1,num(v)/100));
 const color=(v,def="#ffffff")=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v)?v:def;
 const face=makeCanvas(),base=makeCanvas(),mask=makeCanvas(),layer=makeCanvas(),normalCanvas=makeCanvas(),roughCanvas=makeCanvas(),overlay=makeCanvas(),overlayMask=makeCanvas(),effectLayer=makeCanvas();
 const canvases=[face,base,mask,layer,normalCanvas,roughCanvas,overlay,overlayMask,effectLayer];
 const scale=Math.min(2,1536/Math.max(bounds.width,bounds.height),Math.sqrt(800000/(bounds.width*bounds.height)));
 const w=Math.max(2,Math.ceil(bounds.width*scale)),h=Math.max(2,Math.ceil(bounds.height*scale));
 for(const c of [face,base,mask,layer]){c.width=w;c.height=h;}
 normalCanvas.width=normalCanvas.height=roughCanvas.width=roughCanvas.height=128;
 function path(ctx,b,width,height){
  ctx.beginPath();const sx=width/b.width,sy=height/b.height;
  for(const region of regions)for(const ring of [region.outer,...region.holes]){
   ring.forEach((p,i)=>{const x=(p.x-b.minX)*sx,y=(b.maxY-p.y)*sy;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.closePath();
  }
 }
 const maskCtx=mask.getContext("2d");path(maskCtx,bounds,w,h);maskCtx.fillStyle="#fff";maskCtx.fill("evenodd");
 const tex=c=>{const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;};
 const faceMap=tex(face),normalMap=tex(normalCanvas),roughMap=tex(roughCanvas),overlayMap=tex(overlay);normalMap.colorSpace=roughMap.colorSpace=T.NoColorSpace;
 const effectMaterial=new T.MeshBasicMaterial({map:overlayMap,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false});
 const plane=new T.Mesh(new T.PlaneGeometry(1,1),effectMaterial);plane.name="Caption3DV2Decorations";plane.visible=false;plane.renderOrder=1;plane.castShadow=false;plane.receiveShadow=false;plane.userData.captionDecoration=true;model.add(plane);
 let settings={},faceKey="",mapKey="",overlayKey="",frameKey="",hasMap=false,patternActive=false,disposed=false;
 function setDepth(depth){plane.position.z=-depth/2-.05;}
 function innerEffect(ctx,c,strength,radius,dx=0,dy=0){
  if(!(strength>0&&radius>0))return;
  const l=layer.getContext("2d");l.clearRect(0,0,w,h);l.save();l.shadowColor=c;l.shadowBlur=radius*scale;l.shadowOffsetX=dx*scale;l.shadowOffsetY=dy*scale;l.strokeStyle=c;l.lineWidth=radius*scale*2;path(l,bounds,w,h);l.stroke();l.restore();
  l.globalCompositeOperation="destination-in";l.drawImage(mask,0,0);l.globalCompositeOperation="source-over";
  ctx.save();ctx.globalAlpha=pct(strength);ctx.drawImage(layer,0,0);ctx.restore();
 }
 function buildSurface(p,pattern){
  const n=128,ctx=normalCanvas.getContext("2d"),rctx=roughCanvas.getContext("2d"),scratch=makeCanvas();scratch.width=scratch.height=n;
  const sc=scratch.getContext("2d");if(pattern)sc.drawImage(pattern,0,0,n,n);const pix=pattern?sc.getImageData(0,0,n,n).data:null;
  const ni=ctx.createImageData(n,n),ri=rctx.createImageData(n,n),lum=(x,y)=>{if(!pix)return .5;const i=(Math.max(0,Math.min(n-1,y))*n+Math.max(0,Math.min(n-1,x)))*4;return (.2126*pix[i]+.7152*pix[i+1]+.0722*pix[i+2])/255;};
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const i=(y*n+x)*4,nx=(lum(x-1,y)-lum(x+1,y))*pct(p.normalMapStrength)*4,ny=(lum(x,y+1)-lum(x,y-1))*pct(p.normalMapStrength)*4,len=Math.hypot(nx,ny,1);
   ni.data[i]=Math.round(255*(nx/len*.5+.5));ni.data[i+1]=Math.round(255*(ny/len*.5+.5));ni.data[i+2]=Math.round(255*(1/len*.5+.5));ni.data[i+3]=255;
   const gray=Math.round(255*(1-pct(p.roughnessMapStrength)*(1-lum(x,y))));ri.data[i]=ri.data[i+1]=ri.data[i+2]=gray;ri.data[i+3]=255;
  }
  ctx.putImageData(ni,0,0);rctx.putImageData(ri,0,0);normalMap.needsUpdate=roughMap.needsUpdate=true;scratch.width=scratch.height=1;
 }
 function bind(){
  const m=model.material[0],nextMap=hasMap?faceMap:null,nextNormal=patternActive&&pct(settings.normalMapStrength)>0?normalMap:null,nextRough=patternActive&&pct(settings.roughnessMapStrength)>0?roughMap:null;
  if(m.map!==nextMap||m.normalMap!==nextNormal||m.roughnessMap!==nextRough){m.map=nextMap;m.normalMap=nextNormal;m.roughnessMap=nextRough;m.needsUpdate=true;}
  if(hasMap)m.color.set("#ffffff");
 }
 function updateTime(time=0){
  if(disposed||!hasMap)return;
  const p=settings,active=pct(p.highlightStrength)>0,tick=active?Math.floor(num(time)*30):0,k=faceKey+":"+tick;
  if(k===frameKey)return;frameKey=k;const ctx=face.getContext("2d");ctx.clearRect(0,0,w,h);ctx.drawImage(base,0,0);
  if(active){
   const span=Math.hypot(w,h),period=span*2,travel=((tick/30*num(p.highlightSpeed)*scale)%period+period)%period-span,angle=num(p.highlightAngle)*Math.PI/180,half=Math.max(.5,num(p.highlightWidth,16)*scale/2),c=color(p.highlightColor);
   ctx.save();ctx.translate(w/2,h/2);ctx.rotate(angle);const grad=ctx.createLinearGradient(travel-half,0,travel+half,0);grad.addColorStop(0,rgba(c,0));grad.addColorStop(.5,rgba(c,pct(p.highlightStrength)));grad.addColorStop(1,rgba(c,0));ctx.fillStyle=grad;ctx.fillRect(-span,-span,span*2,span*2);ctx.restore();
  }
  faceMap.needsUpdate=true;
 }
 function updateOverlay(p){
  const outlines=[];if(num(spec.stroke)>0)outlines.push({width:spec.stroke,color:color(spec.strokeColor)});
  for(let i=1;i<=4;i++)if(num(p["outline"+i+"Width"])>0)outlines.push({width:p["outline"+i+"Width"],color:color(p["outline"+i+"Color"])});
  outlines.sort((a,b)=>b.width-a.width);
  const k=JSON.stringify([outlines,p.outerGlowColor,p.outerGlowStrength,p.outerGlowBlur,p.shadowColor,p.shadowStrength,p.shadowBlur,p.shadowOffsetX,p.shadowOffsetY,p.opacity]);
  if(k===overlayKey)return;overlayKey=k;
  const glow=pct(p.outerGlowStrength),shadow=pct(p.shadowStrength);plane.visible=!!(outlines.length||glow||shadow);effectMaterial.opacity=pct(p.opacity??100);if(!plane.visible)return;
  const pad=Math.ceil(Math.max(2,(outlines[0]?.width||0)/2,glow?num(p.outerGlowBlur)*3:0,shadow?num(p.shadowBlur)*3+Math.max(Math.abs(num(p.shadowOffsetX)),Math.abs(num(p.shadowOffsetY))):0)+2);
  const b={minX:bounds.minX-pad,maxY:bounds.maxY+pad,width:bounds.width+2*pad,height:bounds.height+2*pad};
  const s=Math.min(2,1536/Math.max(b.width,b.height),Math.sqrt(800000/(b.width*b.height))),ow=Math.max(2,Math.ceil(b.width*s)),oh=Math.max(2,Math.ceil(b.height*s));
  for(const c of [overlay,overlayMask,effectLayer]){c.width=ow;c.height=oh;}
  const ctx=overlay.getContext("2d"),mc=overlayMask.getContext("2d"),lc=effectLayer.getContext("2d");
  path(mc,b,ow,oh);mc.fillStyle="#fff";mc.fill("evenodd");
  function halo(c,a,blur,x,y){
   if(!a)return;
   lc.clearRect(0,0,ow,oh);lc.save();lc.shadowColor=rgba(c,a);lc.shadowBlur=Math.max(0,num(blur)*s);lc.shadowOffsetX=num(x)*s;lc.shadowOffsetY=num(y)*s;lc.drawImage(overlayMask,0,0);lc.restore();
   lc.globalCompositeOperation="destination-out";lc.drawImage(overlayMask,0,0);lc.globalCompositeOperation="source-over";ctx.drawImage(effectLayer,0,0);
  }
  halo(color(p.shadowColor,"#000000"),shadow,p.shadowBlur,p.shadowOffsetX,p.shadowOffsetY);halo(color(p.outerGlowColor),glow,p.outerGlowBlur,0,0);
  for(const o of outlines){ctx.lineJoin="round";ctx.strokeStyle=o.color;ctx.lineWidth=o.width*s;path(ctx,b,ow,oh);ctx.stroke();}
  ctx.globalCompositeOperation="destination-out";ctx.drawImage(overlayMask,0,0);ctx.globalCompositeOperation="source-over";
  plane.scale.set(b.width,b.height,1);plane.position.x=(bounds.minX+bounds.maxX)/2;plane.position.y=(bounds.minY+bounds.maxY)/2;overlayMap.needsUpdate=true;
 }
 function update(p,time=0){
  settings=p||{};p=settings;
  const next=JSON.stringify([p.textureStyle,p.gradientStart,p.gradientEnd,p.gradientAngle,p.color,p.innerGlowColor,p.innerGlowStrength,p.innerGlowRadius,p.innerShadowColor,p.innerShadowStrength,p.innerShadowRadius,p.innerShadowOffsetX,p.innerShadowOffsetY,p.highlightColor,p.highlightStrength,p.highlightWidth,p.highlightSpeed,p.highlightAngle]);
  const nextMapKey=JSON.stringify([p.textureStyle,p.gradientStart,p.gradientEnd,p.gradientAngle,p.normalMapStrength,p.roughnessMapStrength]);
  const style=p.textureStyle||"none";patternActive=style!=="none"&&typeof patternFactory==="function";hasMap=patternActive||pct(p.innerGlowStrength)>0||pct(p.innerShadowStrength)>0||pct(p.highlightStrength)>0;
  if(next!==faceKey||nextMapKey!==mapKey){
   const pattern=patternActive?patternFactory(style,w,h,p):null;
   if(next!==faceKey){faceKey=next;frameKey="";const ctx=base.getContext("2d");ctx.globalCompositeOperation="source-over";ctx.fillStyle=color(p.color);ctx.fillRect(0,0,w,h);
    if(pattern){ctx.drawImage(pattern,0,0,w,h);ctx.globalCompositeOperation="multiply";ctx.fillStyle=color(p.color);ctx.fillRect(0,0,w,h);ctx.globalCompositeOperation="source-over";}
    innerEffect(ctx,color(p.innerGlowColor),p.innerGlowStrength,p.innerGlowRadius);innerEffect(ctx,color(p.innerShadowColor,"#000000"),p.innerShadowStrength,p.innerShadowRadius,p.innerShadowOffsetX,p.innerShadowOffsetY);
   }
   if(nextMapKey!==mapKey){mapKey=nextMapKey;buildSurface(p,pattern);}
   if(pattern)pattern.width=pattern.height=1;
  }
  bind();updateTime(time);updateOverlay(p);
 }
 assignUV(T,model.geometry,bounds);setDepth(model.geometry.userData.extrusionDepth);
 return {update,updateTime,plane,applyGeometry(g){assignUV(T,g,bounds);setDepth(g.userData.extrusionDepth);},dispose(){if(disposed)return;disposed=true;model.remove(plane);plane.geometry.dispose();effectMaterial.dispose();for(const t of [faceMap,normalMap,roughMap,overlayMap])t.dispose();for(const c of canvases)c.width=c.height=1;}};
}
// Validate the projected solid against the source font raster.
function maskBits(rgba){
 const bits=new Uint8Array(Math.ceil(rgba.length/32));
 for(let i=0;i<rgba.length/4;i++)if(rgba[i*4+3]>=128)bits[i>>3]|=1<<(i&7);
 return bits;
}
function maskAgreement(bits,rgba){
 let intersection=0,union=0;
 for(let i=0;i<rgba.length/4;i++){
  const a=!!(bits[i>>3]&(1<<(i&7))),b=rgba[i*4+3]>=128;
  if(a&&b)intersection++;if(a||b)union++;
 }
 return union?intersection/union:0;
}
function projectedAgreement(g,reference){
 const p=g.attributes.position;
 if(!p||p.count%3!==0||p.count>1800000)throw Error("3D字幕V2: 輪郭検証の頂点上限");
 const canvas=document.createElement("canvas");canvas.width=reference.width;canvas.height=reference.height;
 try{
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx)throw Error("3D字幕V2: 輪郭検証Canvasを作成できません");
  const {scale,offsetX,offsetY,width,height}=reference;
  ctx.setTransform(scale,0,0,-scale,width/2-offsetX*scale,height/2+offsetY*scale);
  ctx.beginPath();
  for(let i=0;i<p.count;i+=3){
   // Front and back projections are identical for the mirrored solid.
   if(p.getZ(i)<=0&&p.getZ(i+1)<=0&&p.getZ(i+2)<=0)continue;
   const a={x:p.getX(i),y:p.getY(i)},b={x:p.getX(i+1),y:p.getY(i+1)},c={x:p.getX(i+2),y:p.getY(i+2)};
   const orientation=cross(a,b,c);if(Math.abs(orientation)<1e-10)continue;
   // Common winding makes the nonzero fill the union of projected triangles.
   const [u,v]=orientation>0?[b,c]:[c,b];
   ctx.moveTo(a.x,a.y);ctx.lineTo(u.x,u.y);ctx.lineTo(v.x,v.y);ctx.closePath();
  }
  ctx.fillStyle="#fff";ctx.fill("nonzero");
  return maskAgreement(reference.bits,ctx.getImageData(0,0,width,height).data);
 }finally{canvas.width=canvas.height=1;}
}
// Initial V3 geometry: same algorithm off the main thread, typed-array transfer.
async function initialGeometry(T,regions,options){
 if(typeof root.Worker!=="function"||typeof document==="undefined"||new URLSearchParams(root.location?.search||"").get("caption3dworker")==="0")return null;
 let worker;
 try{worker=new root.Worker(new URL("engine/tokie-caption3d-worker.js?rev=0.37.2-outline4",document.baseURI),{type:"module"});}catch{return null;}
 let timer;
 try{
  const result=await new Promise(resolve=>{
   timer=setTimeout(()=>resolve(null),12000);
   worker.onerror=e=>{e.preventDefault?.();resolve(null);};
   worker.onmessageerror=()=>resolve(null);
   worker.onmessage=e=>resolve(e.data);
   try{worker.postMessage({regions,options});}catch{resolve(null);}
  });
  if(!result)return null;
  if(result.error)throw Error(result.error);
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.BufferAttribute(result.position,3));
  g.setAttribute("normal",new T.BufferAttribute(result.normal,3));
  for(const row of result.groups)g.addGroup(row.start,row.count,row.materialIndex);
  g.userData=result.userData;g.userData.geometryWorker=true;g.computeBoundingBox();g.computeBoundingSphere();
  return g;
 }finally{clearTimeout(timer);worker.terminate();}
}
async function load(T,spec,options,layout,contours,pbr={},debug=false,patternFactory=null){
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
 if(!ctx)throw Error("3D字幕V2: Canvasを作成できません");
 const scale=Math.min(3,4096/Math.max(layout.width,layout.height),Math.sqrt(3500000/(layout.width*layout.height)));
 canvas.width=Math.max(2,Math.floor(layout.width*scale));canvas.height=Math.max(2,Math.floor(layout.height*scale));
 const s=Math.min(canvas.width/layout.width,canvas.height/layout.height),anchor=spec.anchor||[50,50],offsetX=(.5-anchor[0]/100)*layout.width,offsetY=(anchor[1]/100-.5)*layout.height;
 ctx.setTransform(s,0,0,s,(canvas.width-layout.width*s)/2,(canvas.height-layout.height*s)/2);
 ctx.font=spec.font;ctx.textAlign="center";ctx.textBaseline="alphabetic";ctx.fillStyle="#fff";ctx.fillText(spec.text,layout.x,layout.y);
 let outline=null,regions=null,source="",geometry=null,reference=null;const attempts=[],analysisCache=new Map();
 const key=o=>JSON.stringify([o.extrusionDepth,!!o.bevelEnabled,o.bevelSize,o.bevelThickness,o.bevelSegments,Math.max(1,Math.min(4,Number(o.sectionSpacing)||1))]);
 const sweep=options.sweepBevel===true;
 const experimental=sweep||(options.centerlineBevel??(new URLSearchParams(root.location?.search||"").get("caption3dv3")!=="0"));
 const localSweep=options.localSweep??(new URLSearchParams(root.location?.search||"").get("caption3daxis")!=="global");
 const junctionGrid=options.junctionGrid??(new URLSearchParams(root.location?.search||"").get("caption3djunction")!=="legacy");
 const geometryOptions=o=>({...o,distanceBevel:true,centerlineBevel:experimental,sweepBevel:sweep,localSweep,junctionGrid});
 const validateGeometry=g=>{
  try{
   const iou=projectedAgreement(g,reference);
   if(iou<(source==="truetype-multi"?.98:.92))throw Error("3D字幕V2: 元文字とメッシュの輪郭不一致 "+iou.toFixed(3));
   g.userData.outlineSource=source;g.userData.outlineIoU=iou;g.userData.outlineAttempts=attempts.slice();
   g.userData.outlineSummary={schema:outline.schema,pointCount:outline.pointCount,holeCount:outline.holeCount,hasNativeCurves:!!outline.nativeRings};
   if(options.captureDebug===true)g.userData.outlineGraph=describeOutline(outline);
   return g;
  }catch(error){g.dispose();throw error;}
 };
 const isFlat=o=>!o.bevelEnabled||!(Number(o.bevelSize)>0)||!(Number(o.bevelThickness)>0);
 const checked=(g,o)=>{
  const result=validateGeometry(g);
  if(isFlat(o)){
   const diagnostics=result.userData.bevelDiagnostics;
   const minimum=diagnostics.some(d=>d.flatCap?.adaptiveCurves)?.98:diagnostics.some(d=>d.flatCap?.lineFit)?.98:diagnostics.some(d=>d.flatCap?.sparseTolerance>0)?.96:0;
   if(result.userData.outlineIoU<minimum){result.dispose();throw Error("3D字幕: 疎輪郭の一致率不足");}
  }
  return result;
 };
 const make=o=>{
  const build=extra=>solidGeometry(T,outline,o.extrusionDepth,{...geometryOptions(o),...extra,analysisCache});
  try{return checked(build({}),o);}catch(error){
   if(!isFlat(o))throw error;
   if(o.adaptiveCurves!==false&&o.sparseFlat!==false)try{return checked(build({adaptiveCurves:false}),o);}catch{}
   if(o.lineFit!==false&&o.sparseFlat!==false)try{return checked(build({adaptiveCurves:false,lineFit:false}),o);}catch{}
   return validateGeometry(build({sparseFlat:false}));
  }
 };
 const firstMake=async o=>{
  try{
   const g=experimental&&o.captureDebug!==true?await initialGeometry(T,outline.regions,geometryOptions(o)):null;
   if(g)return checked(g,o);
  }catch(error){if(!isFlat(o))throw error;}
  return make(o);
 };
 let geometryKey=key(options),lastError=null;
 try{
  // Raster interpolation can produce coincident threshold vertices or tiny
  // self-intersections after simplification. Retry at half-integer thresholds
  // and finally a binary mask with essentially unsimplified boundary geometry.
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  reference={bits:maskBits(pixels),width:canvas.width,height:canvas.height,scale:s,offsetX,offsetY};
  const raster=(threshold,tolerance,binary=false,simplify=false)=>{
   let data=pixels;
   if(binary){data=new Uint8Array(canvas.width*canvas.height);for(let i=0;i<data.length;i++)data[i]=pixels[i*4+3]>=threshold?255:0;threshold=127.5;}
   const loops=contours.traceAlpha(data,canvas.width,canvas.height,{threshold,tolerance,minArea:.5});
   return regionsFromMask(contours,simplify?simplifyRasterLoops(contours,loops):loops,canvas.width,canvas.height,s,offsetX+.5/s,offsetY-.5/s);
  };
  let nativeRings=null;
  const capture=r=>{nativeRings=r;};
  const multi=options.vectorText!==false&&new URLSearchParams(root.location?.search||"").get("caption3dvector")!=="off";
  const candidates=[["truetype",()=>vectorRegions(T,spec,layout,contours,offsetX,offsetY,{capture})],...(multi?[["truetype-multi",()=>vectorRegions(T,spec,layout,contours,offsetX,offsetY,{capture,multi:true,measure:text=>ctx.measureText(text)})]]:[]),["canvas-raw-rdp",()=>raster(127.5,0,false,true)],["canvas-simplified",()=>raster(96.5,.25,false,true)],["canvas",()=>raster(96.5,.25)],["canvas-simplified",()=>raster(127.5,.05,false,true)],["canvas",()=>raster(127.5,.05)],["canvas-binary",()=>raster(128,.001,true,true)],["canvas-binary",()=>raster(128,.001,true)],["canvas-binary",()=>raster(96,.001,true)],["canvas-raw",()=>raster(127.5,0)]];
  for(const [kind,extract] of candidates){
   try{nativeRings=null;const candidate=extract();if(!candidate?.length){if(kind==="truetype-multi"&&Array.from(spec.text).length>1&&spec.vectorFont)attempts.push({source:kind,reason:"unsupported glyph, layout or outline"});continue;}outline=createOutlineDocument(candidate,kind,nativeRings);regions=outline.regions;analysisCache.clear();source=kind;geometry=await firstMake(options);break;}catch(error){lastError=error;attempts.push({source:kind,reason:String(error.message||error).slice(0,160)});}
  }
  if(!geometry)throw lastError||Error("3D字幕V2: 有効な輪郭がありません");
 }finally{canvas.width=canvas.height=1;}
 const surface=createMaterials(T,pbr,debug);
 const model=new T.Mesh(geometry,surface.materials);model.frustumCulled=false;
 let decorations=null,lastTime=0;try{if(!debug){decorations=createDecorations(T,regions,spec,model,patternFactory);decorations.update(pbr);}}catch(error){decorations?.dispose();surface.dispose();geometry.dispose();throw error;}
 return {T,model,projectSized3D:true,outlineSource:source,contourCount:regions.reduce((sum,r)=>sum+1+r.holes.length,0),holeCount:regions.reduce((sum,r)=>sum+r.holes.length,0),
  setTimelineLighting(active){surface.setTimelineLighting(active);},updatePBR(next){surface.update(next);decorations?.update(next,lastTime);},updateTime(time){lastTime=time;decorations?.updateTime(time);},updateGeometry(next){const k=key(next);if(k===geometryKey)return;const replacement=make(next),old=model.geometry;decorations?.applyGeometry(replacement);model.geometry=replacement;geometryKey=k;old.dispose();},
  dispose(){analysisCache.clear();decorations?.dispose();model.geometry.dispose();surface.dispose();}
 };
}
const api=Object.freeze({solidGeometry,createOutlineDocument,describeOutline,distanceBevel,improveTriangles,optimizeFlatCap,flatCollinearRings,sparseFlatRings,restoreFlatLines,restoreFlatGraph,adaptiveFlatCurve,adaptiveCurveGraph,regionsFromMask,simplifyRasterRing,maskBits,maskAgreement,load,parseTrueType,flattenQuadraticRing,registerFont,unregisterFont,vectorRegions,layoutVectorRun,smoothNormals,createMaterials,outlineBounds,assignUV});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DV2=api;
})(globalThis);
