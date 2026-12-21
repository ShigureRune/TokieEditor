/* V6 independent font outlines and flat correspondence extrusion. No V1-V5 engine calls. */
(function(root){
"use strict";
function parseTrueType(buffer){
 const v=new DataView(buffer instanceof ArrayBuffer?buffer:buffer.buffer,buffer instanceof ArrayBuffer?0:buffer.byteOffset,buffer instanceof ArrayBuffer?buffer.byteLength:buffer.byteLength);
 const u16=p=>v.getUint16(p),i16=p=>v.getInt16(p),u32=p=>v.getUint32(p);
 if(u32(0)!==0x00010000&&u32(0)!==0x74727565)throw Error("Unsupported sfnt");
 const count=u16(4),tables=new Map();if(count>256||12+count*16>v.byteLength)throw Error("Too many tables");
 for(let i=0;i<count;i++){const p=12+i*16,tag=String.fromCharCode(...[0,1,2,3].map(k=>v.getUint8(p+k))),start=u32(p+8),len=u32(p+12);if(tables.has(tag)||start+len>v.byteLength)throw Error("Invalid table");tables.set(tag,{start,len});}
 if(tables.has("fvar"))throw Error("Variable font");
 const get=(tag,min)=>{const t=tables.get(tag);if(!t||t.len<min)throw Error("Missing "+tag);return t;};
 const head=get("head",54),maxp=get("maxp",6),loca=get("loca",2),glyf=get("glyf",0),hhea=get("hhea",36),hmtx=get("hmtx",4),cmap=get("cmap",4);
 const units=u16(head.start+18),format=i16(head.start+50),num=u16(maxp.start+4),metrics=u16(hhea.start+34);
 if(units<16||units>16384||!num||![0,1].includes(format)||!metrics||metrics>num||loca.len<(num+1)*(format?4:2)||hmtx.len<metrics*4)throw Error("Invalid metrics");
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
function registerFont(alias,buffer){try{fontSources.set(alias,parseTrueType(buffer));return true;}catch{fontSources.delete(alias);return false;}}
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

const MAX_PIXELS=3500000,MAX_POINTS=180000,MAX_LOOPS=1024,THRESHOLD=127.5;
const area=r=>r.reduce((s,p,i)=>{const q=r[(i+1)%r.length];return s+p.x*q.y-p.y*q.x;},0)/2;
const bounds=r=>r.reduce((b,p)=>({minX:Math.min(b.minX,p.x),minY:Math.min(b.minY,p.y),maxX:Math.max(b.maxX,p.x),maxY:Math.max(b.maxY,p.y)}),{minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity});
function contains(r,p){let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)yes=!yes;}return yes;}
function maskInput(data,w,h){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<3||h<3||w>4096||h>4096||w*h>MAX_PIXELS||!data||(data.length!==w*h&&data.length!==4*w*h))throw Error("V6: invalid mask size");
 const rgba=data.length===4*w*h,alpha=(x,y)=>data[(y*w+x)*(rgba?4:1)+(rgba?3:0)];
 for(let x=0;x<w;x++)if(alpha(x,0)>THRESHOLD||alpha(x,h-1)>THRESHOLD)throw Error("V6: clipped mask");
 for(let y=0;y<h;y++)if(alpha(0,y)>THRESHOLD||alpha(w-1,y)>THRESHOLD)throw Error("V6: clipped mask");
 return alpha;
}
// Marching squares on exact grid-edge IDs. Half-integer threshold avoids
// vertices at grid corners; diagonal foreground pixels stay disconnected.
function traceMask(data,w,h){
 const alpha=maskInput(data,w,h),points=new Map(),adj=new Map();
 const cases=[[],[[0,3]],[[0,1]],[[3,1]],[[1,2]],[[0,3],[1,2]],[[0,2]],[[3,2]],[[2,3]],[[0,2]],[[0,1],[2,3]],[[1,2]],[[3,1]],[[0,1]],[[0,3]],[]];
 for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){
  const values=[alpha(x,y),alpha(x+1,y),alpha(x+1,y+1),alpha(x,y+1)];
  const mask=values.reduce((m,v,i)=>m|(v>THRESHOLD?1<<i:0),0);if(!cases[mask].length)continue;
  const edges=[[x,y,0,values[0],values[1]],[x+1,y,1,values[1],values[2]],[x,y+1,0,values[3],values[2]],[x,y,1,values[0],values[3]]];
  const id=e=>{const [a,b,d,u,v]=edges[e],k=(b*w+a)*2+d;if(!points.has(k)){const t=(THRESHOLD-u)/(v-u);points.set(k,{x:a+(d?0:t),y:b+(d?t:0)});adj.set(k,[]);if(points.size>MAX_POINTS)throw Error("V6: outline point limit");}return k;};
  for(const [a,b] of cases[mask]){const u=id(a),v=id(b);adj.get(u).push(v);adj.get(v).push(u);}
 }
 if([...adj.values()].some(a=>a.length!==2))throw Error("V6: open or branched outline");
 const used=new Set(),loops=[];
 for(const first of points.keys()){
  if(used.has(first))continue;
  const ring=[];let prev=-1,cur=first;
  do{
   if(used.has(cur))throw Error("V6: repeated outline node");
   used.add(cur);ring.push(points.get(cur));const a=adj.get(cur),next=a[0]===prev?a[1]:a[0];prev=cur;cur=next;
  }while(cur!==first);
  if(ring.length<3||Math.abs(area(ring))<1e-12)throw Error("V6: degenerate outline");
  loops.push(ring);if(loops.length>MAX_LOOPS)throw Error("V6: outline count limit");
 }
 return loops;
}
// Validate native polyline topology before assigning containment. Raster
// topology comes from the closed degree-2 graph above, with no simplification.
function nonIntersecting(rings){
 const edges=[];let work=0;
 const orient=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x),sgn=v=>v>1e-9?1:v< -1e-9?-1:0;
 for(let r=0;r<rings.length;r++)for(let i=0;i<rings[r].length;i++){
  const a=rings[r][i],j=(i+1)%rings[r].length,b=rings[r][j],c=rings[r][(j+1)%rings[r].length];
  if(Math.hypot(a.x-b.x,a.y-b.y)<1e-9)return false;
  if(!sgn(orient(a,b,c))&&(b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y)<0)return false;
  edges.push({r,i,j,a,b,minX:Math.min(a.x,b.x),maxX:Math.max(a.x,b.x),minY:Math.min(a.y,b.y),maxY:Math.max(a.y,b.y)});
 }
 edges.sort((a,b)=>a.minX-b.minX);
 for(let i=0;i<edges.length;i++)for(let j=i+1;j<edges.length;j++){
  const a=edges[i],b=edges[j];if(b.minX>a.maxX+1e-9)break;
  if(++work>500000)return false;
  if(a.maxY+1e-9<b.minY||b.maxY+1e-9<a.minY)continue;
  if(a.r===b.r&&(a.i===b.j||a.j===b.i))continue;
  if(sgn(orient(a.a,a.b,b.a))*sgn(orient(a.a,a.b,b.b))<=0&&sgn(orient(b.a,b.b,a.a))*sgn(orient(b.a,b.b,a.b))<=0)return false;
 }
 return true;
}
function makeOutline(rings,source="canvas-mask",native=null){
 if(!Array.isArray(rings)||!rings.length||rings.length>MAX_LOOPS||rings.reduce((n,r)=>n+r.length,0)>MAX_POINTS)throw Error("V6: missing or excessive outlines");
 const rows=rings.map((r,index)=>{
  if(r.length<3||r.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw Error("V6: invalid outline coordinates");
  const a=area(r);if(Math.abs(a)<1e-12)throw Error("V6: degenerate outline");
  return {index,points:r,area:a,box:bounds(r),parent:null,depth:0};
 }).sort((a,b)=>Math.abs(b.area)-Math.abs(a.area));
 let work=0;
 for(let i=0;i<rows.length;i++){
  const r=rows[i],p=r.points[0];
  for(let j=i-1;j>=0;j--){
   const q=rows[j],b=q.box;if(p.x<=b.minX||p.x>=b.maxX||p.y<=b.minY||p.y>=b.maxY)continue;
   if((work+=q.points.length)>2000000)throw Error("V6: containment work limit");
   if(contains(q.points,p)){r.parent=q;r.depth=q.depth+1;break;}
  }
  if(native&&r.parent&&Math.sign(r.area)===Math.sign(r.parent.area))throw Error("V6: unsupported nonzero winding overlap");
 }
 const normalize=(r,ccw)=>({points:(r.area>0)===ccw?r.points.slice():r.points.slice().reverse(),nativeControls:native?native[r.index]:null});
 const regions=rows.filter(r=>r.depth%2===0).map(r=>({outer:normalize(r,true),holes:rows.filter(h=>h.parent===r).map(h=>normalize(h,false))}));
 const all=regions.flatMap(r=>[r.outer,...r.holes]);
 const box=rows.reduce((b,r)=>({minX:Math.min(b.minX,r.box.minX),minY:Math.min(b.minY,r.box.minY),maxX:Math.max(b.maxX,r.box.maxX),maxY:Math.max(b.maxY,r.box.maxY)}),rows[0].box);
 return {schema:"tokie-caption-v6-outline/1",source,coordinateSpace:"project-px-y-up",regions,bounds:box,pointCount:all.reduce((s,r)=>s+r.points.length,0),ringCount:all.length,holeCount:all.length-regions.length};
}
// Compare the reconstructed outline at every source pixel center using
// scanline parity. Bounded work; never accept a partial validation.
function compareMask(doc,data,w,h,toMask=p=>p){
 const alpha=maskInput(data,w,h),starts=Array.from({length:h},()=>[]);let work=0;
 for(const region of doc.regions)for(const ring of [region.outer,...region.holes]){
  const p=ring.points.map(toMask);
  for(let i=0;i<p.length;i++){
   let a=p[i],b=p[(i+1)%p.length];if(a.y>b.y)[a,b]=[b,a];if(a.y===b.y)continue;
   const from=Math.max(0,Math.ceil(a.y)),until=Math.min(h,Math.ceil(b.y));if(from>=until)continue;
   starts[from].push({a,b,until});
  }
 }
 let active=[],intersection=0,union=0,missing=0,extra=0;
 for(let y=0;y<h;y++){
  active=active.filter(e=>e.until>y);for(const e of starts[y])active.push(e);
  if((work+=active.length)>4000000)throw Error("V6: mask validation work limit");
  const xs=active.map(({a,b})=>a.x+(y-a.y)*(b.x-a.x)/(b.y-a.y)).sort((a,b)=>a-b);
  if(xs.length%2)throw Error("V6: odd scanline intersections");
  let i=0,inside=false;
  for(let x=0;x<w;x++){
   while(i<xs.length&&xs[i]<=x){inside=!inside;i++;}
   const actual=alpha(x,y)>THRESHOLD;
   if(actual||inside)union++;if(actual&&inside)intersection++;if(actual&&!inside)missing++;if(!actual&&inside)extra++;
  }
 }
 return {iou:union?intersection/union:1,missing,extra,union};
}
function maskOutline(data,w,h,scale=1,offsetX=0,offsetY=0){
 if(!(scale>0)||![scale,offsetX,offsetY].every(Number.isFinite))throw Error("V6: invalid mask transform");
 const loops=traceMask(data,w,h);const project=p=>({x:(p.x+.5-w/2)/scale+offsetX,y:(h/2-p.y-.5)/scale+offsetY});
 const doc=makeOutline(loops.map(r=>r.map(project)));
 const check=compareMask(doc,data,w,h,p=>({x:(p.x-offsetX)*scale+w/2-.5,y:h/2-(p.y-offsetY)*scale-.5}));
 if(check.missing||check.extra)throw Error("V6: raster round-trip mismatch");
 return {...doc,validation:check};
}
function nativeOutline(spec,layout,measure,offsetX,offsetY){
 const font=fontSources.get(spec.vectorFont),chars=Array.from(spec.text);
 if(!font||!chars.length||chars.length>64||!chars.every(c=>/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{P}A-Za-z0-9 \u3000]$/u.test(c))||/\p{Mark}/u.test(spec.text))return null;
 const glyphs=chars.map(c=>font.glyph(c.codePointAt(0),{composite:true,empty:/^[ \u3000]$/.test(c)}));
 if(glyphs.some(g=>!g))return null;
 const scale=spec.size/glyphs[0].units,run=layoutVectorRun(chars,glyphs,scale,measure);
 if(!run)return null;
 const native=[],rings=[];let remaining=18000;
 for(let i=0;i<glyphs.length;i++)for(const r of glyphs[i].rings){
  const control=r.map(p=>({x:offsetX+(p.x+run.positions[i]-run.total/2)*scale,y:offsetY+layout.height/2-layout.y+p.y*scale,on:p.on}));
  const points=flattenQuadraticRing(control,.08,remaining);remaining-=points.length;if(remaining<=0||points.length<3)return null;
  rings.push(points);native.push(control);
 }
 if(!rings.length||!nonIntersecting(rings))return null;
 return makeOutline(rings,"truetype-direct",native);
}
function topologyMatches(a,b,tolerance){
 if(a.ringCount!==b.ringCount||a.holeCount!==b.holeCount||a.regions.length!==b.regions.length)return false;
 const list=d=>d.regions.flatMap(r=>[{role:"outer",box:bounds(r.outer.points)},...r.holes.map(h=>({role:"hole",box:bounds(h.points)}))]);
 const remaining=list(b);
 for(const r of list(a)){
  const j=remaining.findIndex(q=>q.role===r.role&&Object.keys(r.box).every(k=>Math.abs(r.box[k]-q.box[k])<=tolerance));
  if(j<0)return false;remaining.splice(j,1);
 }return true;
}
function extractOutline(spec,layout){
 if(!spec||typeof spec.text!=="string"||!spec.text.trim()||spec.text.length>600||/[\r\n\t]/.test(spec.text)||!(spec.size>0)||!layout||![layout.width,layout.height,layout.x,layout.y].every(Number.isFinite)||layout.width<=0||layout.height<=0)throw Error("V6: invalid caption");
 const canvas=root.document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("V6: Canvas unavailable");
 const scale=Math.min(4,4096/Math.max(layout.width,layout.height),Math.sqrt(MAX_PIXELS/(layout.width*layout.height)));
 canvas.width=Math.max(3,Math.floor(layout.width*scale));canvas.height=Math.max(3,Math.floor(layout.height*scale));
 const w=canvas.width,h=canvas.height,s=Math.min(w/layout.width,h/layout.height),anchor=spec.anchor||[50,50],ox=(.5-anchor[0]/100)*layout.width,oy=(anchor[1]/100-.5)*layout.height;
 try{
  ctx.setTransform(s,0,0,s,(w-layout.width*s)/2,(h-layout.height*s)/2);ctx.font=spec.font;ctx.textAlign="center";ctx.textBaseline="alphabetic";ctx.fillStyle="#fff";ctx.fillText(spec.text,layout.x,layout.y);
  const data=ctx.getImageData(0,0,w,h).data,reference=maskOutline(data,w,h,s,ox,oy);
  let reason=spec.vectorFont?"unsupported or nonmatching TrueType":"no registered font bytes";
  if(spec.vectorFont)try{
   const direct=nativeOutline(spec,layout,t=>ctx.measureText(t),ox,oy);
   if(direct){
    const check=compareMask(direct,data,w,h,p=>({x:(p.x-ox)*s+w/2-.5,y:h/2-(p.y-oy)*s-.5}));
    if(check.iou>=.98&&topologyMatches(direct,reference,1.5/s))return {...direct,validation:check,reference:{scale:s,ringCount:reference.ringCount,holeCount:reference.holeCount}};
    reason="native shape or topology mismatch (IoU "+check.iou.toFixed(4)+")";
   }
  }catch(e){reason=String(e.message||e);}
  return {...reference,reference:{scale:s,ringCount:reference.ringCount,holeCount:reference.holeCount},fallbackReason:reason};
 }finally{canvas.width=canvas.height=1;}
}

/* Two copies of each outline, joined edge-for-edge. Only the planar caps
 * are triangulated. No inset, bevel, resampling or legacy caption engine. */
function packFlatRegions(T,doc,depth){
 if(!Number.isFinite(depth)||depth<=0||!Number.isFinite(Math.fround(depth/2))||Math.fround(depth/2)<=0)throw Error("V6: invalid extrusion depth");
 if(doc?.schema!=="tokie-caption-v6-outline/1"||!doc.regions?.length)throw Error("V6: invalid outline");
 const regions=[];let count=0,faceCount=0;
 for(const region of doc.regions){
  const rings=[region.outer,...region.holes].map(r=>r.points.map(p=>({x:Math.fround(p.x),y:Math.fround(p.y)})));
  for(let k=0;k<rings.length;k++){
   const ring=rings[k],signed=area(ring);
   if(ring.length<3||!Number.isFinite(signed)||(k===0?signed<=0:signed>=0)||ring.some((p,i)=>p.x===ring[(i+1)%ring.length].x&&p.y===ring[(i+1)%ring.length].y))throw Error("V6: invalid extrusion ring");
  }
  const points=rings.flat(),vectors=rings.map(r=>r.map(p=>new T.Vector2(p.x,p.y)));
  count+=points.length;if(count>MAX_POINTS)throw Error("V6: mesh point limit");
  const triangles=T.ShapeUtils.triangulateShape(vectors[0],vectors.slice(1));
  let sum=0;const faces=[];
  for(const face of triangles){
   if(face.length!==3||face.some(i=>!Number.isInteger(i)||i<0||i>=points.length))throw Error("V6: invalid cap index");
   let [a,b,c]=face;const p=points[a],q=points[b],r=points[c],cross=(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
   if(!Number.isFinite(cross)||cross===0)throw Error("V6: degenerate cap");
   if(cross<0)[b,c]=[c,b];
   faces.push([a,b,c]);sum+=Math.abs(cross)/2;
  }
  const expected=rings.reduce((n,r)=>n+area(r),0);
  if(!(expected>0)||!faces.length||Math.abs(sum-expected)>Math.max(1e-7,expected*1e-5))throw Error("V6: cap area mismatch");
  faceCount+=faces.length;regions.push({rings,points,faces});
 }
 // Separate cap and side vertices keep the 90-degree edges sharp.
 // Each wall quad shares one normal across its two coplanar triangles.
 const positions=new Float32Array(count*6*3),normals=new Float32Array(positions.length),uv=new Float32Array(count*6*2);
 const capCount=faceCount*6,sideCount=count*6,indices=new Uint32Array(capCount+sideCount);
 const box=doc.bounds,w=Math.max(1e-9,box.maxX-box.minX),h=Math.max(1e-9,box.maxY-box.minY),z=depth/2;
 let vertex=0,cap=0,side=capCount;
 function put(p,pz,nx,ny,nz){
  const i=vertex++;positions.set([p.x,p.y,pz],3*i);normals.set([nx,ny,nz],3*i);uv.set([(p.x-box.minX)/w,(p.y-box.minY)/h],2*i);return i;
 }
 for(const {rings,points,faces} of regions){
  const front=vertex;for(const p of points)put(p,z,0,0,1);
  const back=vertex;for(const p of points)put(p,-z,0,0,-1);
  for(const [a,b,c] of faces){indices.set([front+a,front+b,front+c,back+a,back+c,back+b],cap);cap+=6;}
  for(const ring of rings)for(let i=0;i<ring.length;i++){
   const a=ring[i],b=ring[(i+1)%ring.length],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),nx=dy/len,ny=-dx/len;
   const j=vertex;put(a,-z,nx,ny,0);put(b,-z,nx,ny,0);put(b,z,nx,ny,0);put(a,z,nx,ny,0);
   indices.set([j,j+1,j+2,j,j+2,j+3],side);side+=6;
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.BufferAttribute(positions,3));g.setAttribute("normal",new T.BufferAttribute(normals,3));g.setAttribute("uv",new T.BufferAttribute(uv,2));g.setIndex(new T.BufferAttribute(indices,1));
 g.addGroup(0,capCount,0);g.addGroup(capCount,sideCount,1);
 g.computeBoundingBox();g.computeBoundingSphere();
 g.userData={outlineSource:doc.source,outlineIoU:doc.validation?.iou,outlineSummary:{pointCount:count,holeCount:doc.holeCount,ringCount:doc.ringCount},bevelRegions:[],v6:{stage:"flat-extrusion",depth,wallQuads:count,capTriangles:capCount/3,sideTriangles:sideCount/3,bevelApplied:false}};
 return g;
}
// Split solid components, not characters. A region owns its immediate holes;
// nested solid islands are separate. Retain caption-wide UV coordinates.
// The pivot is fixed from the ORIGINAL outline, never from a scaled contour.
function boundsCenter(b){
 const x=b.minX+(b.maxX-b.minX)/2,y=b.minY+(b.maxY-b.minY)/2;
 if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("V6: invalid center");
 return {x,y};
}
function splitRegions(doc){
 if(doc?.schema!=="tokie-caption-v6-outline/1"||!doc.regions?.length||doc.regions.length>MAX_LOOPS)throw Error("V6: invalid regions");
 let total=0;const captionCenter=boundsCenter(doc.bounds);
 return doc.regions.map((region,id)=>{
  const rings=[region.outer,...region.holes],pointCount=rings.reduce((n,r)=>n+r.points.length,0);
  if((total+=pointCount)>MAX_POINTS)throw Error("V6: mesh point limit");
  const regionBounds=bounds(region.outer.points),center=boundsCenter(regionBounds);
  const centerOffset={x:center.x-captionCenter.x,y:center.y-captionCenter.y};
  return {...doc,regionId:id,regions:[region],pointCount,ringCount:rings.length,holeCount:region.holes.length,regionBounds,center,captionCenter,centerOffset};
 });
}
// Scale a point about its component's fixed pivot, then apply a SHARED
// caption translation. All centers retain their original pairwise offsets.
// Outer and hole points must use the same component transform. This helper
// does not inset a contour and is not called by the current flat renderer.
function transformRegionPoint(part,p,scale=1,translation={x:0,y:0}){
 const c=part?.center;
 if(!c||![c.x,c.y,p?.x,p?.y,scale,translation?.x,translation?.y].every(Number.isFinite)||scale<=0)throw Error("V6: invalid region transform");
 const x=c.x+(p.x-c.x)*scale+translation.x,y=c.y+(p.y-c.y)*scale+translation.y;
 if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("V6: invalid transformed point");
 return {x,y};
}
// Topology-preserving negative polygon offset (2D reverse clipping).
// The filled side is always the left of the oriented contour, including holes.
// Keep one miter intersection per original vertex; refuse topology changes.
function insetRings(rings,width){
 return rings.map(r=>r.map((p,i)=>{
  const a=r[(i+r.length-1)%r.length],b=r[(i+1)%r.length];
  const l=Math.hypot(p.x-a.x,p.y-a.y),m=Math.hypot(b.x-p.x,b.y-p.y);
  if(!(l>0&&m>0))throw Error("duplicate boundary");
  const u={x:-(p.y-a.y)/l,y:(p.x-a.x)/l},v={x:-(b.y-p.y)/m,y:(b.x-p.x)/m};
  const k=1+u.x*v.x+u.y*v.y;if(k<.03125)throw Error("acute miter limit");
  return {x:Math.fround(p.x+width*(u.x+v.x)/k),y:Math.fround(p.y+width*(u.y+v.y)/k)};
 }));
}
// Continuous moving-edge collision detection. Each endpoint moves linearly.
// A first intersection must contain an endpoint on the other segment (or
// collinear overlap). Solve the orientation polynomial, then test containment.
function sweptSafe(rings,cap){
 const edges=[],eps=1e-7,lerp=(p,q,t)=>({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t});
 const cross=(a,b)=>a.x*b.y-a.y*b.x,sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
 for(let r=0;r<rings.length;r++)for(let i=0;i<rings[r].length;i++){
  const j=(i+1)%rings[r].length,a=rings[r][i],b=rings[r][j],A=cap[r][i],B=cap[r][j];
  const d=sub(b,a),e=sub(B,A),len=Math.hypot(d.x,d.y);
  if(!(len>eps)||d.x*e.x+d.y*e.y<=eps*len)return false;
  const ps=[a,b,A,B];edges.push({r,i,j,a,b,A,B,...bounds(ps)});
 }
 function contact(edge,p,P){
  const u=sub(edge.b,edge.a),v=sub(sub(edge.B,edge.A),u),q=sub(p,edge.a),w=sub(sub(P,edge.A),q);
  const c=cross(u,q),b=cross(v,q)+cross(u,w),a=cross(v,w);
  const times=[0,1],tol=1e-10*Math.max(1,Math.abs(a),Math.abs(b),Math.abs(c));
  if(Math.abs(a)<=tol){
   if(Math.abs(b)>tol)times.push(-c/b);
   else if(Math.abs(c)<=tol){
    // Collinear throughout: projected endpoint equality can start overlap.
    const axis=Math.abs(u.x)>=Math.abs(u.y)?"x":"y";
    for(const [x,y] of [[edge.a,edge.A],[edge.b,edge.B]]){
     const f=p[axis]-x[axis],g=P[axis]-y[axis];if(f!==g)times.push(f/(f-g));
    }
   }
  }else{
   const disc=b*b-4*a*c;if(disc>=-tol){const s=Math.sqrt(Math.max(0,disc)),h=-.5*(b+(b>=0?s:-s));if(h)times.push(h/a,c/h);else times.push(-b/(2*a));}
  }
  return times.some(t=>{
   if(!Number.isFinite(t)||t< -eps||t>1+eps)return false;t=Math.max(0,Math.min(1,t));
   const x=lerp(edge.a,edge.A,t),y=lerp(edge.b,edge.B,t),z=lerp(p,P,t),d=sub(y,x),e=sub(z,x),l=Math.hypot(d.x,d.y);
   return Math.abs(cross(d,e))<=eps*Math.max(1,l)&&e.x*d.x+e.y*d.y>=-eps*l&&(z.x-y.x)*d.x+(z.y-y.y)*d.y<=eps*l;
  });
 }
 edges.sort((a,b)=>a.minX-b.minX);let work=0;
 for(let i=0;i<edges.length;i++)for(let j=i+1;j<edges.length;j++){
  const a=edges[i],b=edges[j];if(b.minX>a.maxX+eps)break;
  if(++work>500000)return false;
  if(a.maxY+eps<b.minY||b.maxY+eps<a.minY||a.r===b.r&&(a.i===b.j||a.j===b.i))continue;
  if(contact(a,b.a,b.A)||contact(a,b.b,b.B)||contact(b,a.a,a.A)||contact(b,a.b,a.B))return false;
 }
 return true;
}
function clippedCap(rings,width,collisionCheck=true){
 const cap=insetRings(rings,width);
 if(cap.some((r,i)=>Math.sign(area(r))!==Math.sign(area(rings[i]))||Math.abs(area(r))<1e-8))throw Error("collapsed ring");
 // Experimental bypass of the offset collision gate only. Keep winding,
 // cap triangulation and the band containment/mesh validity checks.
 if(collisionCheck&&(!nonIntersecting(cap)||!sweptSafe(rings,cap)))throw Error("offset collision");
 // A valid inward sweep cannot change containment. Check final holes too.
 const escaped=cap.slice(1).findIndex(h=>!contains(cap[0],h[0]));if(escaped>=0)throw Error("escaped hole (ring "+(escaped+1)+")");
 const filled=r=>r.reduce((n,p)=>n+area(p),0);
 if(!(filled(cap)>0&&filled(cap)<filled(rings)))throw Error("invalid clipped area");
 return cap;
}
// Earcut may omit exactly collinear boundary vertices. Restore those on the
// cap, without changing the boundary or connecting different components.
function capFaces(T,rings){
 // Try the unchanged boundary first. On a triangulator failure, retry at
 // the same geometry with only near-collinear input vertices omitted.
 // Reinsert every omitted boundary vertex and validate the full mesh below.
 try{return capFacesAttempt(T,rings,0,0);}
 catch(first){
  const box=bounds(rings.flat()),scale=Math.max(1,Math.abs(box.minX),Math.abs(box.maxX),Math.abs(box.minY),Math.abs(box.maxY));
  // Float32 coordinate rounding, capped far below a raster pixel.
  const tolerance=Math.min(.001,Math.max(1e-7,scale*2**-22));
  const errors=[String(first.message||first)];
  for(const [tol,shift] of [[tolerance,0],[tolerance,1],[0,1]]){
   try{return capFacesAttempt(T,rings,tol,shift);}
   catch(err){errors.push(String(err.message||err));}
  }
  throw Error(errors[0]+" (cap retry: "+[...new Set(errors.slice(1))].join("; ")+")");
 }
}
function capFacesAttempt(T,rings,tolerance,shift){
 const points=rings.flat(),next=[],ringIds=[],edges=new Map(),key=(a,b)=>a<b?a+":"+b:b+":"+a;
 let base=0;
 const selection=rings.map((ring,r)=>{
  const ids=[];
  for(let i=0;i<ring.length;i++){
   next[base+i]=base+(i+1)%ring.length;ringIds[base+i]=r;
   const a=ring[(i+ring.length-1)%ring.length],p=ring[i],b=ring[(i+1)%ring.length],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
   const t=len?((p.x-a.x)*dx+(p.y-a.y)*dy)/(len*len):0;
   if(!tolerance||!(len>0&&t>0&&t<1&&Math.abs((p.x-a.x)*dy-(p.y-a.y)*dx)<=tolerance*len))ids.push(base+i);
  }
  const kept=ids.length>=3?ids:ring.map((_,i)=>base+i);
  base+=ring.length;
  if(!shift)return kept;
  const pivot=Math.floor(kept.length/2);return kept.slice(pivot).concat(kept.slice(0,pivot));
 });
 const mapping=selection.flat(),vectors=selection.map(ids=>ids.map(i=>new T.Vector2(points[i].x,points[i].y)));
 const faces=T.ShapeUtils.triangulateShape(vectors[0],vectors.slice(1)).map(face=>{
  const f=face.map(i=>mapping[i]);
  if(f.some(i=>!Number.isInteger(i)))throw Error("invalid cap index");
  const [a,b,c]=f.map(i=>points[i]),s=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  if(!Number.isFinite(s)||!s)throw Error("degenerate cap triangle");
  return s>0?f:[f[0],f[2],f[1]];
 });
 for(const f of faces)for(let i=0;i<3;i++){const k=key(f[i],f[(i+1)%3]);edges.set(k,(edges.get(k)||0)+1);}
 const result=[],centroids=[];let sum=0;
 function add(a,b,c){
  const p=points[a],q=points[b],r=points[c],s=(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
  if(!(s>0))throw Error("invalid cap winding");sum+=s/2;result.push([a,b,c]);
 }
 for(const f of faces){
  const polygon=[];
  for(let i=0;i<3;i++){
   const a=f[i],b=f[(i+1)%3];polygon.push(a);
   if(edges.get(key(a,b))!==1||next[a]===b)continue;
   if(ringIds[a]!==ringIds[b])throw Error("unmatched cap edge (cross-ring boundary)");
   const p=points[a],q=points[b],dx=q.x-p.x,dy=q.y-p.y,len=Math.hypot(dx,dy);
   if(!(len>0))throw Error("unmatched cap edge (zero length)");
   let j=next[a],steps=0,previous=0;
   while(j!==b&&steps++<next.length){
    if(j===a)throw Error("unmatched cap boundary");
    const r=points[j],x=r.x-p.x,y=r.y-p.y,t=(x*dx+y*dy)/(len*len),distance=Math.abs(x*dy-y*dx)/len;
    const limit=Math.max(tolerance,1e-7/Math.min(1,len));
    if(distance>limit||!(t>previous&&t<1))throw Error("unmatched cap edge (ring "+ringIds[a]+", vertex "+j+", deviation "+distance.toFixed(6)+")");
    polygon.push(j);previous=t;j=next[j];
   }
   if(j!==b)throw Error("cap boundary walk limit");
  }
  if(polygon.length===3)add(...f);
  else{
   const c=points.length,ps=f.map(i=>points[i]);centroids.push({index:c,parents:f});points.push({x:Math.fround((ps[0].x+ps[1].x+ps[2].x)/3),y:Math.fround((ps[0].y+ps[1].y+ps[2].y)/3)});
   for(let i=0;i<polygon.length;i++)add(polygon[i],polygon[(i+1)%polygon.length],c);
  }
 }
 const expected=rings.reduce((n,r)=>n+area(r),0);
 if(!result.length||Math.abs(sum-expected)>Math.max(1e-7,expected*1e-5))throw Error("clipped cap area mismatch");
 const counts=new Map();for(const f of result)for(let i=0;i<3;i++){const k=key(f[i],f[(i+1)%3]);counts.set(k,(counts.get(k)||0)+1);}
 const boundary=new Set(next.map((j,i)=>key(i,j)));
 if([...boundary].some(k=>counts.get(k)!==1)||[...counts].some(([k,n])=>n!==(boundary.has(k)?1:2)))throw Error("open clipped cap");
 return {points,faces:result,centroids};
}
// A tiny raster chamfer or zigzag may disappear long before the actual
// stroke collapses. Simplify ONLY the cap construction input, not the
// original side contour. Each retained chord stays within tolerance of
// the original polyline and retains original winding.
function simplifyCapRing(r,tolerance){
 if(r.length<=4)return r;
 let far=1,best=0;
 for(let i=1;i<r.length;i++){const d=(r[i].x-r[0].x)**2+(r[i].y-r[0].y)**2;if(d>best){best=d;far=i;}}
 const keep=new Set([0,far]),stack=[[0,far],[far,r.length]];let work=0;
 while(stack.length){
  const [a,b]=stack.pop(),p=r[a],q=r[b%r.length],dx=q.x-p.x,dy=q.y-p.y,l=dx*dx+dy*dy;
  let split=-1,max=tolerance*tolerance;
  for(let i=a+1;i<b;i++){
   if(++work>500000)throw Error("cap simplification work limit");
   const v=r[i],x=v.x-p.x,y=v.y-p.y,t=l?Math.max(0,Math.min(1,(x*dx+y*dy)/l)):0,d=(x-t*dx)**2+(y-t*dy)**2;
   if(d>max){max=d;split=i;}
  }
  if(split>=0){keep.add(split);stack.push([a,split],[split,b]);}
 }
 const out=[...keep].sort((a,b)=>a-b).map(i=>r[i]);
 if(out.length<3||Math.sign(area(out))!==Math.sign(area(r)))throw Error("simplification collapsed ring");
 return out;
}
// A topology-preserving clipped cap with fewer vertices may still be
// perfectly valid. Instead of forcing one-to-one edge correspondence,
// triangulate only the disjoint 2D bands between the exact shoulder
// outlines and the new cap. Their projected interiors never overlap.
function clippedBands(T,rings,width,collisionCheck){
 const tolerance=Math.min(.45,width*.45),simple=rings.map(r=>simplifyCapRing(r,tolerance));
 if(simple.every((r,i)=>r.length===rings[i].length))throw Error("no fine cap vertices to simplify");
 if(!nonIntersecting(simple))throw Error("simplified contour intersection");
 const cap=clippedCap(simple,width,collisionCheck);
 if(!nonIntersecting([...rings,...cap]))throw Error("clipped band boundary intersection");
 // Original outer contains inset outer; expanded holes contain only their
 // own original hole. Reject contacts, engulfed holes and cross-band nesting.
 if(!contains(rings[0],cap[0][0]))throw Error("cap outside original outer");
 for(let i=1;i<rings.length;i++){
  if(!contains(cap[0],cap[i][0])||!contains(cap[i],rings[i][0]))throw Error("invalid clipped hole band");
  for(let j=1;j<rings.length;j++)if(i!==j&&(contains(cap[i],cap[j][0])||contains(cap[i],rings[j][0])))throw Error("overlapping clipped holes");
 }
 const bands=[];
 for(let i=0;i<rings.length;i++){
  const outer=i===0?rings[i]:cap[i].slice().reverse(),hole=i===0?cap[i].slice().reverse():rings[i];
  const data=capFaces(T,[outer,hole]),levels=data.points.map((p,j)=>j<outer.length?(i===0?0:1):(i===0?1:0));
  for(const c of data.centroids)levels[c.index]=c.parents.reduce((s,j)=>s+levels[j],0)/3;
  bands.push({...data,levels});
 }
 return {cap,data:capFaces(T,cap),bands,tolerance,removed:rings.reduce((n,r,i)=>n+r.length-simple[i].length,0)};
}

// A polygon erosion may split caps or merge holes. Keep the exact shoulder
// and triangulate the planar difference between original and eroded solids.
function topologyBevel(T,rings,width){
 const C=root.ClipperLib||(typeof module==="object"&&module.exports?require("./vendor/clipper-v6.js"):null);
 const P=root.poly2tri||(typeof module==="object"&&module.exports?require("./vendor/poly2tri-v6.js"):null);
 if(!C||!P)throw Error("topology bevel dependencies unavailable");
 const scale=1048576,encode=r=>r.map(p=>({X:Math.round(p.x*scale),Y:Math.round(p.y*scale)}));
 const offset=new C.ClipperOffset(8,.01*scale),paths=new C.Paths();
 offset.AddPaths(rings.map(encode),C.JoinType.jtMiter,C.EndType.etClosedPolygon);
 offset.Execute(paths,-width*scale);
 const same=(a,b)=>a.x===b.x&&a.y===b.y;
 const cap=paths.map(r=>{
  const out=[];for(const p of r){const q={x:Math.fround(p.X/scale),y:Math.fround(p.Y/scale)};if(!out.length||!same(out.at(-1),q))out.push(q);}
  if(out.length>1&&same(out[0],out.at(-1)))out.pop();
  return out;
 }).filter(r=>r.length>=3&&Math.abs(area(r))>1e-8);
 if(!cap.length)throw Error("topology cap entirely collapsed");
 if(cap.length+rings.length>MAX_LOOPS||cap.reduce((n,r)=>n+r.length,0)>12000)throw Error("topology cap limit");
 // Validate actual output boundaries; independent of the optional swept gate.
 if(!nonIntersecting([...rings,...cap]))throw Error("topology boundaries intersect or exceed validation budget");
 const inside=p=>contains(rings[0],p)&&!rings.slice(1).some(h=>contains(h,p));
 if(cap.some(r=>!inside(r[0])))throw Error("topology cap outside solid");
 const capDoc=makeOutline(cap),bandDoc=makeOutline([...rings,...cap]),capPoints=new Set(cap.flat());
 const groupRings=r=>[r.outer.points,...r.holes.map(h=>h.points)];
 const filled=doc=>doc.regions.reduce((n,r)=>n+groupRings(r).reduce((v,p)=>v+area(p),0),0);
 const originalArea=rings.reduce((n,p)=>n+area(p),0),capArea=filled(capDoc),bandArea=filled(bandDoc);
 if(!(capArea>0&&bandArea>0)||Math.abs(originalArea-capArea-bandArea)>Math.max(1e-7,originalArea*1e-6))throw Error("topology difference area mismatch");
 function constrained(rs){
  const points=rs.flat(),next=[],coords=[],key=(a,b)=>a<b?a+":"+b:b+":"+a;
  let base=0;for(const ring of rs){
   coords.push(ring.map((p,i)=>{const q=new P.Point(p.x,p.y);q.tokieIndex=base+i;next[base+i]=base+(i+1)%ring.length;return q;}));base+=ring.length;
  }
  const ctx=new P.SweepContext(coords[0],{cloneArrays:true});ctx.addHoles(coords.slice(1));ctx.triangulate();
  let sum=0;const counts=new Map();
  const faces=ctx.getTriangles().map(tri=>{
   const f=tri.getPoints().map(p=>p.tokieIndex);
   if(f.some(i=>!Number.isInteger(i)||i<0||i>=points.length))throw Error("invalid topology index");
   const [a,b,c]=f.map(i=>points[i]),s=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
   if(!Number.isFinite(s)||!s)throw Error("degenerate topology triangle");
   if(s<0)[f[1],f[2]]=[f[2],f[1]];
   sum+=Math.abs(s)/2;
   for(let i=0;i<3;i++){const k=key(f[i],f[(i+1)%3]);counts.set(k,(counts.get(k)||0)+1);}
   return f;
  });
  const expected=rs.reduce((n,p)=>n+area(p),0),boundary=new Set(next.map((j,i)=>key(i,j)));
  if(!faces.length||Math.abs(sum-expected)>Math.max(1e-7,expected*1e-5))throw Error("topology triangle area mismatch");
  if([...boundary].some(k=>counts.get(k)!==1)||[...counts].some(([k,n])=>n!==(boundary.has(k)?1:2)))throw Error("open topology triangulation");
  return {points,faces,centroids:[]};
 }
 const data={points:[],faces:[]};
 for(const region of capDoc.regions){const d=constrained(groupRings(region)),base=data.points.length;data.points.push(...d.points);for(const f of d.faces)data.faces.push(f.map(i=>i+base));}
 const bands=bandDoc.regions.map(region=>{const d=constrained(groupRings(region));return {...d,levels:d.points.map(p=>capPoints.has(p)?1:0)};});
 return {cap,data,bands,capRegions:capDoc.regions.length,mode:"topology-band",removed:0,tolerance:0};
}

function bevelSettings(options={}){
 const width=Number(options.bevelSize??0),thickness=Number(options.bevelThickness??0);
 return {width:options.bevelEnabled&&Number.isFinite(width)&&width>0?width:0,thickness:Number.isFinite(thickness)&&thickness>0?thickness:0,collisionCheck:options.collisionCheck!==false};
}
function beveledPart(T,part,depth,settings){
 const {width:requested,thickness,collisionCheck}=settings;
 if(!requested||!thickness)return packFlatRegions(T,part,depth);
 const region=part.regions[0],rings=[region.outer,...region.holes].map(r=>r.points.map(p=>({x:Math.fround(p.x),y:Math.fround(p.y)})));
 const z=Math.fround(depth/2);let reason="inset unavailable";
 // Try two geometry algorithms at the same requested width per component.
 // Keep same-width cap cleanup; never retry with a narrower width.
 if(rings.reduce((n,r)=>n+r.length,0)<=12000&&z>0&&Number.isFinite(z)){
  const width=requested;
  for(const mode of ["existing","topology"]){
   try{
    let cap,data,bands=null,cleanup=null;
    if(mode==="topology"){cleanup=topologyBevel(T,rings,width);({cap,data,bands}=cleanup);}
    else try{cap=clippedCap(rings,width,collisionCheck);data=capFaces(T,cap);}
    catch(directError){try{cleanup=clippedBands(T,rings,width,collisionCheck);({cap,data,bands}=cleanup);}catch(cleanupError){throw Error('direct: '+String(directError.message||directError)+'; '+String(cleanupError.message||cleanupError));}}
    const shoulder=Math.fround(z-Math.min(depth*.49,thickness));
    if(!(shoulder>0&&shoulder<z))throw Error("unrepresentable bevel depth");
    const positions=[],normals=[],uv=[],faces=[],sides=[],bevels=[],box=part.bounds,w=Math.max(1e-9,box.maxX-box.minX),h=Math.max(1e-9,box.maxY-box.minY);
    function put(p,Z,n){
     const i=positions.length/3;positions.push(p.x,p.y,Z);normals.push(...n);uv.push((p.x-box.minX)/w,(p.y-box.minY)/h);return i;
    }
    const count=data.points.length;
    for(const p of data.points)put(p,z,[0,0,1]);for(const p of data.points)put(p,-z,[0,0,-1]);
    for(const [a,b,c] of data.faces)faces.push(a,b,c,count+a,count+c,count+b);
    function quad(a,az,b,bz,c,cz,d,dz,target){
     const u=[b.x-a.x,b.y-a.y,bz-az],v=[c.x-a.x,c.y-a.y,cz-az],q=[d.x-a.x,d.y-a.y,dz-az];
     const cross=(x,y)=>[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];
     const n=cross(u,v),m=cross(v,q),l=Math.hypot(...n),k=Math.hypot(...m);
     if(!(l>0&&k>0&&n.reduce((s,x,i)=>s+x*m[i],0)>0))throw Error("twisted bevel quad");
     const normal=n.map((x,i)=>x/l+m[i]/k),len=Math.hypot(...normal),unit=normal.map(x=>x/len);
     const j=put(a,az,unit);put(b,bz,unit);put(c,cz,unit);put(d,dz,unit);target.push(j,j+1,j+2,j,j+2,j+3);
    }
    for(let r=0;r<rings.length;r++)for(let i=0;i<rings[r].length;i++){
     const j=(i+1)%rings[r].length,a=rings[r][i],b=rings[r][j];
     quad(a,-shoulder,b,-shoulder,b,shoulder,a,shoulder,sides);
     if(!bands){const A=cap[r][i],B=cap[r][j];quad(a,shoulder,b,shoulder,B,z,A,z,bevels);quad(A,-z,B,-z,b,-shoulder,a,-shoulder,bevels);}
    }
    if(bands)for(const band of bands)for(const face of band.faces)for(const sign of [1,-1]){
     const order=sign>0?face:[face[0],face[2],face[1]],p=order.map(i=>band.points[i]),Z=order.map(i=>Math.fround(sign*(shoulder+(z-shoulder)*band.levels[i])));
     const u=[p[1].x-p[0].x,p[1].y-p[0].y,Z[1]-Z[0]],v=[p[2].x-p[0].x,p[2].y-p[0].y,Z[2]-Z[0]];
     const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n);
     if(!(l>0&&sign*n[2]>0))throw Error("invalid clipped band triangle");
     const unit=n.map(x=>x/l),j=positions.length/3;for(let k=0;k<3;k++)put(p[k],Z[k],unit);bevels.push(j,j+1,j+2);
    }
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(positions,3));g.setAttribute("normal",new T.Float32BufferAttribute(normals,3));g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    g.setIndex(new T.BufferAttribute(Uint32Array.from([...faces,...sides,...bevels]),1));g.addGroup(0,faces.length,0);g.addGroup(faces.length,sides.length,1);g.addGroup(faces.length+sides.length,bevels.length,2);
    g.computeBoundingBox();g.computeBoundingSphere();
    g.userData={outlineSource:part.source,outlineIoU:part.validation?.iou,outlineSummary:{pointCount:part.pointCount,holeCount:part.holeCount,ringCount:part.ringCount},bevelRegions:[{width,depth:z-shoulder,removed:cleanup?.removed||0,reason:'ok'}],v6:{stage:"inset-bevel",depth,wallQuads:part.pointCount,capTriangles:faces.length/3,sideTriangles:sides.length/3,bevelTriangles:bevels.length/3,bevelApplied:true,clip:{width,depth:z-shoulder,shoulder,cap,mode:cleanup?.mode||(bands?"clipped-band":"correspondence"),capRegions:cleanup?.capRegions||1,removed:cleanup?.removed||0,tolerance:cleanup?.tolerance||0,reason:"ok"}}};
    return g;
   }catch(e){reason=(mode==="topology"?reason+"; topology: ":"")+String(e.message||e);}
  }
 }else reason="component point or depth limit";
 reason="bevel rejected (auto shrink off): "+reason;
 const g=packFlatRegions(T,part,depth);g.userData.bevelRegions=[{width:0,depth:0,reason}];g.userData.v6.clip={width:0,depth:0,reason};return g;
}
// Independently generate each component with the existing extrusion routine.
// Pack only for rendering: no inter-component edges, no extra draw calls.
function uncutGeometry(T,doc,depth,options={}){
 const parts=splitRegions(doc),meshes=[],settings=bevelSettings(options);
 let merged=null;
 try{
  for(const part of parts)meshes.push(beveledPart(T,part,depth,settings));
  const count=meshes.reduce((n,g)=>n+g.attributes.position.count,0);
  const capCount=meshes.reduce((n,g)=>n+g.groups[0].count,0),sideCount=meshes.reduce((n,g)=>n+g.groups[1].count,0);
  const bevelCount=meshes.reduce((n,g)=>n+(g.groups[2]?.count||0),0);
  const ranges=[];let vertex=0,cap=0,side=capCount,bevel=capCount+sideCount;
  if(meshes.length===1){
   const g=meshes[0],p=parts[0];
   g.userData.v6.collisionCheck=settings.collisionCheck;g.userData.v6.captionCenter=p.captionCenter;g.userData.v6.regions=[{id:p.regionId,bounds:p.regionBounds,center:p.center,centerOffset:p.centerOffset,pointCount:p.pointCount,holeCount:p.holeCount,vertexStart:0,vertexCount:count,capStart:0,capCount,sideStart:capCount,sideCount,bevelStart:capCount+sideCount,bevelCount,clip:g.userData.v6.clip}];
   meshes.length=0;return g;
  }
  const position=new Float32Array(count*3),normal=new Float32Array(count*3),uv=new Float32Array(count*2),indices=new Uint32Array(capCount+sideCount+bevelCount);
  for(let i=0;i<meshes.length;i++){
   const g=meshes[i],p=parts[i],a=g.groups[0],b=g.groups[1],n=g.attributes.position.count,idx=g.index.array;
   position.set(g.attributes.position.array,vertex*3);normal.set(g.attributes.normal.array,vertex*3);uv.set(g.attributes.uv.array,vertex*2);
   for(let j=0;j<a.count;j++)indices[cap+j]=idx[a.start+j]+vertex;
   for(let j=0;j<b.count;j++)indices[side+j]=idx[b.start+j]+vertex;
   const c=g.groups[2];if(c)for(let j=0;j<c.count;j++)indices[bevel+j]=idx[c.start+j]+vertex;
   ranges.push({id:p.regionId,bounds:p.regionBounds,center:p.center,centerOffset:p.centerOffset,pointCount:p.pointCount,holeCount:p.holeCount,vertexStart:vertex,vertexCount:n,capStart:cap,capCount:a.count,sideStart:side,sideCount:b.count,bevelStart:bevel,bevelCount:c?.count||0,clip:g.userData.v6.clip});
   vertex+=n;cap+=a.count;side+=b.count;bevel+=c?.count||0;
  }
  merged=new T.BufferGeometry();
  merged.setAttribute("position",new T.BufferAttribute(position,3));merged.setAttribute("normal",new T.BufferAttribute(normal,3));merged.setAttribute("uv",new T.BufferAttribute(uv,2));merged.setIndex(new T.BufferAttribute(indices,1));
  merged.addGroup(0,capCount,0);merged.addGroup(capCount,sideCount,1);if(bevelCount)merged.addGroup(capCount+sideCount,bevelCount,2);merged.computeBoundingBox();merged.computeBoundingSphere();
  const points=parts.reduce((n,p)=>n+p.pointCount,0);
  merged.userData={outlineSource:doc.source,outlineIoU:doc.validation?.iou,outlineSummary:{pointCount:points,holeCount:doc.holeCount,ringCount:doc.ringCount},bevelRegions:settings.width&&settings.thickness?ranges.map(r=>({width:r.clip?.width||0,depth:r.clip?.depth||0,removed:r.clip?.removed||0,reason:r.clip?.reason})):[],v6:{stage:bevelCount?"inset-bevel":"flat-extrusion",depth,wallQuads:points,capTriangles:capCount/3,sideTriangles:sideCount/3,bevelTriangles:bevelCount/3,bevelApplied:bevelCount>0,collisionCheck:settings.collisionCheck,captionCenter:parts[0].captionCenter,regions:ranges}};
  return merged;
 }catch(e){merged?.dispose();throw e;}finally{for(const g of meshes)g.dispose();}
}
function flatGeometry(T,doc,depth,options={}){
 const original=uncutGeometry(T,doc,depth,options);
 if(!options.captionCutEnabled)return original;
 try{
  const api=root.TokieCaptionCut||(typeof module==="object"&&module.exports?require("./tokie-caption-cut.js"):null);
  if(!api)throw Error("字幕切断エンジンを読み込めませんでした。");
  return api.cut(T,original,{axis:options.captionCutAxis??"x",position:options.captionCutPosition??0,invert:options.captionCutInvert??false});
 }finally{original.dispose();}
}
function geometrySettingsKey(options){
 return JSON.stringify([bevelSettings(options),!!options.captionCutEnabled,options.captionCutEnabled?[options.captionCutAxis??"x",options.captionCutPosition??0,!!options.captionCutInvert]:null]);
}
function captionLayout(spec){
 const canvas=root.document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)throw Error("V6: Canvas unavailable");
 try{
  ctx.font=spec.font;ctx.textAlign="center";ctx.textBaseline="alphabetic";const m=ctx.measureText(spec.text);
  if(![m.width,m.actualBoundingBoxLeft,m.actualBoundingBoxRight,m.actualBoundingBoxAscent,m.actualBoundingBoxDescent,m.fontBoundingBoxAscent,m.fontBoundingBoxDescent,spec.size].every(Number.isFinite))throw Error("V6: invalid text metrics");
  const baseline=(m.fontBoundingBoxAscent-m.fontBoundingBoxDescent)/2;
  const width=Math.ceil(2*(Math.max(m.width/2,m.actualBoundingBoxLeft,m.actualBoundingBoxRight)+4)),height=Math.ceil(2*(Math.max(spec.size*(spec.lineHeight||1.2)/2,m.actualBoundingBoxAscent-baseline,baseline+m.actualBoundingBoxDescent)+4));
  if(width>4096||height>4096||width*height>4194304)throw Error("V6: caption too large");
  return {width,height,x:width/2,y:height/2+baseline};
 }finally{canvas.width=canvas.height=1;}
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
function createMaterials(T,settings={},debug=false,coordinateScale=1){
 const studio=debug?null:acquireStudio(T),materials=debug?[0xffffff,0x9ba3af,0xd9e0e8].map(color=>new T.MeshBasicMaterial({color,side:T.FrontSide,toneMapped:false})):Array.from({length:3},()=>new T.MeshPhysicalMaterial({side:T.FrontSide,envMap:studio.texture,envMapIntensity:1.35,toneMapped:false}));
 const procApi=root.TokieProceduralSurface||(typeof module==="object"&&module.exports?require("./tokie-procedural-surface.js"):null);
 const procedural=debug?[]:materials.map(m=>procApi.attach(T,m,[coordinateScale,coordinateScale,coordinateScale]));
 let disposed=false;
 function update(p={}){
  if(debug||disposed)return;
  const num=(key,fallback,min,max)=>Number.isFinite(p[key])?Math.max(min,Math.min(max,p[key])):fallback;
  const pct=(key,fallback=0)=>num(key,fallback,0,100)/100;
  const colors=[p.color||"#ffffff",p.sideColor||p.color||"#ffffff",p.bevelColor||p.color||"#ffffff"];
  for(let i=0;i<materials.length;i++){
   const m=materials[i],before=[m.transparent,m.transmission>0,m.clearcoat>0,m.iridescence>0,m.anisotropy>0,m.dispersion>0].join(":");
   procedural[i]?.update({...p,color:colors[i]});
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
 return {materials,update,updateTime(t){for(const p of procedural)p.updateTime(t);},setTimelineLighting(active){if(!debug&&!disposed)for(const m of materials)m.envMapIntensity=active ? 0 : 1.35;},dispose(){if(disposed)return;disposed=true;for(const m of materials)m.dispose();studio?.dispose();}};
}
const status=Object.freeze({version:"v6",schema:"tokie-caption3d-v6/1",implemented:true,outlineImplemented:true,stage:"inset-bevel",bevelImplemented:true,message:"V6: 2D内側オフセットによる1分割ベベル。幅の自動縮小なし。生成失敗時は該当領域をベベルなしで表示します。"});
function describe(){return status;}
// The interactive/Chromium V6 experiment skips the offset collision
// gate by default. Explicit ?caption3dv6collision=1 restores the
// previous behavior. Low-level geometry callers retain checked defaults.
function collisionOptions(options={},search=root.location?.search||""){
 return {...options,collisionCheck:options.collisionCheck??(new URLSearchParams(search).get("caption3dv6collision")==="1")};
}
async function load(spec,options={},pbr={},debug=false){
 if(!spec||typeof spec.text!=="string"||!spec.text.trim())return null;
 const doc=extractOutline(spec,captionLayout(spec)),T=await import("three");
 options=collisionOptions(options);
 let depth=Number(options.extrusionDepth??16),key=geometrySettingsKey(options),geometry=flatGeometry(T,doc,depth,options);
 let surface;try{surface=createMaterials(T,pbr,debug,2/Math.max(1,spec.size));}catch(e){geometry.dispose();throw e;}
 const model=new T.Mesh(geometry,surface.materials);model.frustumCulled=false;
 let disposed=false;
 return {T,model,projectSized3D:true,outlineSource:doc.source,contourCount:doc.ringCount,holeCount:doc.holeCount,debugOutline:debug?doc:undefined,updatePBR:surface.update,setTimelineLighting:surface.setTimelineLighting,updateTime:surface.updateTime,
  updateGeometry(next={}){if(disposed)return;next=collisionOptions({...options,...next});const d=Number(next.extrusionDepth??depth),k=geometrySettingsKey(next);if(d===depth&&k===key)return;const replacement=flatGeometry(T,doc,d,next),old=geometry;geometry=replacement;model.geometry=replacement;depth=d;key=k;options=next;old.dispose();},
  dispose(){if(disposed)return;disposed=true;geometry.dispose();surface.dispose();}
 };
}
const api=Object.freeze({version:"v6",describe,load,registerFont,unregisterFont,parseTrueType,flattenQuadraticRing,nativeOutline,traceMask,makeOutline,compareMask,maskOutline,nonIntersecting,topologyMatches,extractOutline,splitRegions,transformRegionPoint,clippedCap,capFaces,collisionOptions,flatGeometry,createMaterials});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DV6=api;
})(globalThis);
