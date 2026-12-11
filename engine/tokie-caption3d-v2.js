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
 function glyph(cp){
  const id=glyphId(cp);if(!id||id>=num)return null;
  const offset=i=>format?u32(loca.start+4*i):2*u16(loca.start+2*i);
  const a=offset(id),b=offset(id+1);if(b<=a||b>glyf.len||b-a<10)return null;
  let p=glyf.start+a;const end=glyf.start+b,n=i16(p);if(n<=0||n>2048)return null;p+=10;
  const read8=()=>{if(p>=end)throw Error("Glyph bounds");return v.getUint8(p++);},read16=()=>{if(p+2>end)throw Error("Glyph bounds");const x=u16(p);p+=2;return x;};
  const ends=Array.from({length:n},read16),total=ends.at(-1)+1;if(total>32768||ends.some((x,i)=>i>0&&x<=ends[i-1]))return null;
  const instructions=read16();p+=instructions;if(p>end)return null;
  const flags=[];while(flags.length<total){const flag=read8();flags.push(flag);if(flag&8){const repeat=read8();if(flags.length+repeat>total)return null;for(let i=0;i<repeat;i++)flags.push(flag);}}
  const coord=(short,same)=>{let x=0;return flags.map(flag=>{if(flag&short)x+=(flag&same?1:-1)*read8();else if(!(flag&same)){const q=read16();x+=q>=32768?q-65536:q;}return x;});};
  const xs=coord(2,16),ys=coord(4,32),rings=[];let begin=0;
  for(const last of ends){const ring=[];for(let i=begin;i<=last;i++)ring.push({x:xs[i],y:ys[i],on:!!(flags[i]&1)});rings.push(ring);begin=last+1;}
  return {rings,advance:u16(hmtx.start+4*Math.min(id,metrics-1)),units};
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
function vectorRegions(T,spec,layout,contours,offsetX,offsetY){
 // Only exact registered face and a single independent glyph. Canvas retains
 // shaping, fallback, composites, synthetic styles and unsupported font formats.
 const chars=Array.from(spec.text),font=fontSources.get(spec.vectorFont);
 if(!font||chars.length!==1||/\p{Mark}/u.test(chars[0]))return null;
 try{
  const glyph=font.glyph(chars[0].codePointAt(0));if(!glyph)return null;
  const scale=spec.size/glyph.units;if(!Number.isFinite(scale)||scale<=0)return null;
  let remaining=18000;const loops=[];for(const ring of glyph.rings){const points=flattenQuadraticRing(ring,Math.max(.01,.18/scale),remaining);remaining-=points.length;if(remaining<=0)return null;if(points.length>=3)loops.push({points,area:signedArea(points)});else return null;}
  if(!loops.length||loops.some(l=>Math.abs(l.area)<1e-8)||!boundariesSafe(loops.map(l=>l.points),loops.map(l=>l.points)))return null;
  const rows=contours.nestLoops(loops);
  // TrueType nonzero winding: reject nested rings with the same orientation,
  // instead of turning overlapping filled outlines into incorrect holes.
  if(rows.some(r=>r.parent&&Math.sign(r.area)===Math.sign(r.parent.area)))return null;
  const points=r=>r.points.map(p=>({x:offsetX+(p.x-glyph.advance/2)*scale,y:offsetY+layout.height/2-layout.y+p.y*scale}));
  return rows.filter(r=>r.depth%2===0).map(r=>({outer:points(r),holes:rows.filter(h=>h.parent===r).map(points)}));
 }catch{return null;}
}
// Average incident face normals at coincident vertices only within a crease
// angle. Use angle weights, preserve sharp glyph corners and planar caps.
function smoothNormals(g,crease=50){
 const p=g.attributes.position,n=g.attributes.normal,groups=new Map(),capEnd=g.groups[0].count,limit=Math.cos(crease*Math.PI/180);
 const unit=(a,b)=>{const v=b.map((x,i)=>x-a[i]),l=Math.hypot(...v);return l?v.map(x=>x/l):[0,0,0];};
 const vertex=i=>[p.getX(i),p.getY(i),p.getZ(i)],normal=i=>[n.getX(i),n.getY(i),n.getZ(i)];
 for(let i=capEnd;i<p.count;i+=3){const vs=[vertex(i),vertex(i+1),vertex(i+2)];for(let j=0;j<3;j++){const a=unit(vs[j],vs[(j+1)%3]),b=unit(vs[j],vs[(j+2)%3]),weight=Math.acos(Math.max(-1,Math.min(1,a.reduce((s,x,k)=>s+x*b[k],0)))),index=i+j,key=vs[j].join(",");if(!groups.has(key))groups.set(key,[]);groups.get(key).push({index,normal:normal(index),weight});}}
 for(const entries of groups.values()){if(entries.length>128)continue;for(const e of entries){const sum=[0,0,0];for(const f of entries){if(e.normal.reduce((s,x,k)=>s+x*f.normal[k],0)<limit)continue;for(let k=0;k<3;k++)sum[k]+=f.normal[k]*f.weight;}const l=Math.hypot(...sum);if(l>1e-10)n.setXYZ(e.index,...sum.map(x=>x/l));}}
 n.needsUpdate=true;return g;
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
 g.computeVertexNormals();if(bevels.length)smoothNormals(g);g.computeBoundingBox();g.computeBoundingSphere();
 g.userData.caption3DVersion=2;g.userData.extrusionDepth=depth;g.userData.bevelRegions=report;
 return g;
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
 return {materials,update,dispose(){if(disposed)return;disposed=true;for(const m of materials)m.dispose();studio?.dispose();}};
}
async function load(T,spec,options,layout,contours,pbr={},debug=false){
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
 if(!ctx)throw Error("3D字幕V2: Canvasを作成できません");
 const scale=Math.min(3,4096/Math.max(layout.width,layout.height),Math.sqrt(3500000/(layout.width*layout.height)));
 canvas.width=Math.max(2,Math.floor(layout.width*scale));canvas.height=Math.max(2,Math.floor(layout.height*scale));
 const s=Math.min(canvas.width/layout.width,canvas.height/layout.height),anchor=spec.anchor||[50,50],offsetX=(.5-anchor[0]/100)*layout.width,offsetY=(anchor[1]/100-.5)*layout.height;
 ctx.setTransform(s,0,0,s,(canvas.width-layout.width*s)/2,(canvas.height-layout.height*s)/2);
 ctx.font=spec.font;ctx.textAlign="center";ctx.textBaseline="alphabetic";ctx.fillStyle="#fff";ctx.fillText(spec.text,layout.x,layout.y);
 let regions=vectorRegions(T,spec,layout,contours,offsetX,offsetY),source=regions?"truetype":"canvas";
 const rasterRegions=()=>{const loops=contours.traceAlpha(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{threshold:96,tolerance:.25,minArea:.5});return regionsFromMask(contours,loops,canvas.width,canvas.height,s,offsetX,offsetY);};
 if(!regions)regions=rasterRegions();
 const key=o=>JSON.stringify([o.extrusionDepth,!!o.bevelEnabled,o.bevelSize,o.bevelThickness,o.bevelSegments]);
 const make=o=>{const g=solidGeometry(T,regions,o.extrusionDepth,o);g.userData.outlineSource=source;return g;};
 let geometryKey=key(options),geometry;
 try{try{geometry=make(options);}catch(error){if(source!=="truetype")throw error;regions=rasterRegions();source="canvas";geometry=make(options);}}finally{canvas.width=canvas.height=1;}
 const surface=createMaterials(T,pbr,debug);
 const model=new T.Mesh(geometry,surface.materials);model.frustumCulled=false;
 return {T,model,projectSized3D:true,outlineSource:source,contourCount:regions.reduce((sum,r)=>sum+1+r.holes.length,0),holeCount:regions.reduce((sum,r)=>sum+r.holes.length,0),
  updatePBR(next){surface.update(next);},updateTime(){},updateGeometry(next){const k=key(next);if(k===geometryKey)return;const replacement=make(next),old=model.geometry;model.geometry=replacement;geometryKey=k;old.dispose();},
  dispose(){model.geometry.dispose();surface.dispose();}
 };
}
const api=Object.freeze({solidGeometry,regionsFromMask,load,parseTrueType,flattenQuadraticRing,registerFont,unregisterFont,vectorRegions,smoothNormals,createMaterials});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DV2=api;
})(globalThis);
