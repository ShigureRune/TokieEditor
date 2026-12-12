const test=require("node:test"),assert=require("node:assert/strict");
const v6=require("../engine/tokie-caption3d-v6.js"),preview=require("../engine/tokie-model-preview.js");

test("V6 is selected by default and explicit legacy flags remain available",()=>{
 assert.equal(preview.caption3DVersion(""),"v6");
 assert.equal(preview.caption3DVersion("?caption3dv6=0"),"v5");
 assert.equal(preview.caption3DVersion("?caption3dv6=1"),"v6");
 assert.equal(preview.caption3DVersion("?caption3dv6=1&caption3dv2=0"),"v6");
 assert.equal(preview.caption3DVersion("?caption3dv3=1"),"v3");
 assert.equal(preview.caption3DVersion("?caption3dv3=0"),"v2");
 assert.equal(preview.caption3DVersion("?caption3dv2=0"),"v1");
});
test("V6 implements flat extrusion and straight inset bevels",async()=>{
 assert.equal(v6.describe().implemented,true);
 assert.equal(v6.describe().stage,"inset-bevel");
 assert.equal(v6.describe().bevelImplemented,true);
 assert.equal(await v6.load({text:""},{},{}),null);
});
test("V6 preview dispatch never enters V2-V5 or the legacy rendering path",async()=>{
 const saved=new Map();
 for(const key of ["location","TokieCaption3DV6","TokieCaption3DV2","document"]){
  saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
 }
 const fail=()=>{throw Error("legacy path entered");};
 try{
  Object.defineProperty(globalThis,"location",{configurable:true,value:{search:"?caption3dv6=1"}});
  Object.defineProperty(globalThis,"TokieCaption3DV6",{configurable:true,value:{load:async()=>null}});
  Object.defineProperty(globalThis,"TokieCaption3DV2",{configurable:true,get:fail});
  Object.defineProperty(globalThis,"document",{configurable:true,get:fail});
  assert.equal(await preview.loadCaption3D({text:"字幕"},{bevelEnabled:true},{}),null);
  Object.defineProperty(globalThis,"TokieCaption3DV6",{configurable:true,value:undefined});
  await assert.rejects(preview.loadCaption3D({text:"字幕"},{bevelEnabled:false},{}),/V6/);
 }finally{for(const [key,descriptor] of saved){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
});

function mask(w,h,fn){return Uint8Array.from({length:w*h},(_,i)=>fn(i%w,Math.floor(i/w))?255:0);}
test("V6 outline preserves holes, disconnected islands and nesting with exact raster round trip",()=>{
 const w=40,h=32,data=mask(w,h,(x,y)=>(x>=3&&x<=24&&y>=3&&y<=26&&!(x>=8&&x<=19&&y>=8&&y<=21))||(x>=11&&x<=15&&y>=11&&y<=16)||(x>=30&&x<=34&&y>=8&&y<=18));
 const doc=v6.maskOutline(data,w,h,2,5,-3);
 assert.equal(doc.regions.length,3);assert.equal(doc.holeCount,1);assert.equal(doc.ringCount,4);assert.equal(doc.validation.iou,1);
 assert.equal(doc.validation.missing,0);assert.equal(doc.validation.extra,0);
 const signed=r=>r.reduce((s,p,i)=>{const q=r[(i+1)%r.length];return s+p.x*q.y-p.y*q.x;},0)/2;
 for(const r of doc.regions){assert.ok(signed(r.outer.points)>0);for(const hole of r.holes)assert.ok(signed(hole.points)<0);}
});
test("V6 outline handles diagonal pixels, one-pixel dots, grayscale and RGBA",()=>{
 const w=9,h=9,data=mask(w,h,(x,y)=>(x===2&&y===2)||(x===3&&y===3)||(x===6&&y===6));
 data[2*w+2]=128;data[3*w+3]=180;data[2*w+3]=127;
 const doc=v6.maskOutline(data,w,h);assert.equal(doc.regions.length,3);assert.equal(doc.validation.iou,1);
 const rgba=new Uint8Array(w*h*4);data.forEach((v,i)=>rgba[i*4+3]=v);
 assert.deepEqual(v6.maskOutline(rgba,w,h),doc);
});
test("V6 outline rejects clipped, empty, malformed and self-intersecting inputs",()=>{
 assert.throws(()=>v6.maskOutline(mask(9,9,(x,y)=>x===0&&y===4),9,9),/clipped/);
 assert.throws(()=>v6.maskOutline(new Uint8Array(81),9,9),/missing/);
 assert.throws(()=>v6.traceMask(new Uint8Array(5),9,9),/size/);
 const bow=[[0,0],[8,8],[0,8],[8,0]].map(([x,y])=>({x,y}));assert.equal(v6.nonIntersecting([bow]),false);
 assert.throws(()=>v6.parseTrueType(new ArrayBuffer(8)));
});
test("V6 independent outline round trips 96 deterministic small masks",()=>{
 let seed=12345;
 for(let k=0;k<96;k++){
  const w=12,h=12,data=mask(w,h,(x,y)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return x>0&&y>0&&x<w-1&&y<h-1&&(seed>>>29)<3;});
  data[w+1]=255;
  const d=v6.maskOutline(data,w,h,1.7,-2.3,4.1);
  assert.equal(d.validation.iou,1);assert.ok(d.pointCount>=3);
 }
});
test("V6 native quadratic flattening keeps implied on-curve points",()=>{
 const p=v6.flattenQuadraticRing([{x:0,y:0,on:true},{x:0,y:10,on:false},{x:10,y:10,on:false},{x:10,y:0,on:true}],.08);
 assert.ok(p.some(q=>q.x===5&&q.y===10));assert.deepEqual(p[0],{x:0,y:0});
});

test("V6 TrueType reads safe XY composites and empty glyph metrics, rejects ambiguous placement",()=>{
 const sizes={head:54,maxp:6,loca:10,glyf:52,hhea:36,hmtx:16,cmap:44},tags=Object.keys(sizes),buffer=new ArrayBuffer(512),v=new DataView(buffer);
 const offsets={};let pos=12+16*tags.length;v.setUint32(0,0x10000);v.setUint16(4,tags.length);
 tags.forEach((tag,i)=>{const p=12+i*16;[...tag].forEach((c,j)=>v.setUint8(p+j,c.charCodeAt(0)));v.setUint32(p+8,pos);v.setUint32(p+12,sizes[tag]);offsets[tag]=pos;pos+=sizes[tag];});
 v.setUint16(offsets.head+18,1000);v.setUint16(offsets.maxp+4,4);v.setUint16(offsets.hhea+34,4);
 [0,0,17,26,26].forEach((q,i)=>v.setUint16(offsets.loca+i*2,q));
 [600,600,700,250].forEach((q,i)=>v.setUint16(offsets.hmtx+i*4,q));
 let p=offsets.glyf;v.setInt16(p,1);v.setUint16(p+10,3);for(let i=0;i<4;i++)v.setUint8(p+14+i,1);
 [0,400,0,-400,0,0,500,0].forEach((x,i)=>v.setInt16(p+18+2*i,x));
 p+=34;v.setInt16(p,-1);v.setUint16(p+10,3);v.setUint16(p+12,1);v.setInt16(p+14,100);v.setInt16(p+16,-50);
 const composite=p;
 p=offsets.cmap;v.setUint16(p+2,1);v.setUint16(p+4,3);v.setUint16(p+6,1);v.setUint32(p+8,12);p+=12;v.setUint16(p,4);v.setUint16(p+2,32);v.setUint16(p+6,4);
 v.setUint16(p+14,67);v.setUint16(p+16,65535);v.setUint16(p+20,65);v.setUint16(p+22,65535);v.setInt16(p+24,-64);v.setInt16(p+26,1);
 const font=v6.parseTrueType(buffer);
 assert.equal(font.glyph(66),null);
 assert.deepEqual(font.glyph(66,{composite:true}).rings[0].map(q=>[q.x,q.y]),[[100,-50],[500,-50],[500,450],[100,450]]);
 assert.equal(font.glyph(67),null);assert.deepEqual(font.glyph(67,{empty:true}),{rings:[],advance:250,units:1000});
 v.setUint16(composite+10,1);assert.equal(font.glyph(66,{composite:true}),null);
 v.setUint16(composite+10,3);v.setUint16(composite+12,2);assert.equal(font.glyph(66,{composite:true}),null);
});

test("V6 registered TrueType sfnt decodes a simple glyph and rejects missing characters",()=>{
 const sizes={head:54,maxp:6,loca:6,glyf:34,hhea:36,hmtx:8,cmap:44},tags=Object.keys(sizes),buffer=new ArrayBuffer(512),v=new DataView(buffer);
 const offsets={};let pos=12+16*tags.length;v.setUint32(0,0x10000);v.setUint16(4,tags.length);
 tags.forEach((tag,i)=>{const p=12+i*16;[...tag].forEach((c,j)=>v.setUint8(p+j,c.charCodeAt(0)));v.setUint32(p+8,pos);v.setUint32(p+12,sizes[tag]);offsets[tag]=pos;pos+=sizes[tag];});
 v.setUint16(offsets.head+18,1000);v.setUint16(offsets.maxp+4,2);v.setUint16(offsets.loca+4,17);v.setUint16(offsets.hhea+34,2);v.setUint16(offsets.hmtx+4,600);
 let p=offsets.glyf;v.setInt16(p,1);v.setUint16(p+10,3);v.setUint16(p+12,0);for(let i=0;i<4;i++)v.setUint8(p+14+i,1);
 [0,400,0,-400,0,0,500,0].forEach((x,i)=>v.setInt16(p+18+2*i,x));
 p=offsets.cmap;v.setUint16(p+2,1);v.setUint16(p+4,3);v.setUint16(p+6,1);v.setUint32(p+8,12);p+=12;v.setUint16(p,4);v.setUint16(p+2,32);v.setUint16(p+6,4);
 v.setUint16(p+14,65);v.setUint16(p+16,65535);v.setUint16(p+20,65);v.setUint16(p+22,65535);v.setInt16(p+24,-64);v.setInt16(p+26,1);
 const font=v6.parseTrueType(buffer),glyph=font.glyph(65);
 assert.equal(glyph.advance,600);assert.equal(glyph.units,1000);
 assert.deepEqual(glyph.rings[0].map(p=>[p.x,p.y]),[[0,0],[400,0],[400,500],[0,500]]);
 assert.equal(font.glyph(66),null);
 v6.registerFont("v6-fixture",buffer);
 try{
  const doc=v6.nativeOutline({text:"AA",size:100,vectorFont:"v6-fixture"},{height:100,y:50},s=>s.length*60,0,0);
  assert.equal(doc.source,"truetype-direct");assert.equal(doc.regions.length,2);assert.equal(doc.pointCount,8);
  assert.ok(doc.regions.every(r=>r.outer.nativeControls.length===4));
  assert.equal(v6.nativeOutline({text:"AB",size:100,vectorFont:"v6-fixture"},{height:100,y:50},s=>s.length*60,0,0),null);
 }finally{v6.unregisterFont("v6-fixture");}
});

const {pathToFileURL}=require("node:url"),path=require("node:path");
const three=()=>import(pathToFileURL(path.resolve(__dirname,"../engine/vendor/three-r170/build/three.module.min.js")).href);
const rectangle=(x,y,X,Y)=>[{x,y},{x:X,y},{x:X,y:Y},{x,y:Y}];
test("V6 connects every corresponding edge, including hole walls and the closing edge",async()=>{
 const T=await three(),outer=rectangle(-10,-8,10,8),hole=rectangle(-3,-3,3,3),doc=v6.makeOutline([outer,hole]);
 for(const depth of [1,16,100]){
  const g=v6.flatGeometry(T,doc,depth);
  try{
   assert.equal(g.boundingBox.min.z,-depth/2);assert.equal(g.boundingBox.max.z,depth/2);
   assert.equal(g.boundingBox.min.x,-10);assert.equal(g.boundingBox.max.x,10);
   const {position:p,normal:n}=g.attributes,index=g.index.array,wall=g.groups[1];
   assert.equal(wall.count,doc.pointCount*6);assert.equal(g.userData.v6.bevelApplied,false);
   const vertex=i=>[p.getX(i),p.getY(i),p.getZ(i)];
   const edges=new Map();let capArea=0;
   for(let i=0;i<index.length;i+=3){
    const a=vertex(index[i]),b=vertex(index[i+1]),c=vertex(index[i+2]);
    for(const [u,v] of [[a,b],[b,c],[c,a]]){const k=[u.join(","),v.join(",")].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
    const u=b.map((x,k)=>x-a[k]),v=c.map((x,k)=>x-a[k]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const id=index[i];assert.ok(cross[0]*n.getX(id)+cross[1]*n.getY(id)+cross[2]*n.getZ(id)>0);
    if(i<wall.start&&a[2]>0)capArea+=cross[2]/2;
   }
   assert.equal(capArea,284);assert.ok([...edges.values()].every(n=>n===2));
   for(let i=wall.start;i<index.length;i+=6){
    const [a,b,c,d,e,f]=Array.from(index.slice(i,i+6),vertex);
    assert.deepEqual(a,d);assert.deepEqual(c,e);assert.deepEqual(a.slice(0,2),f.slice(0,2));assert.deepEqual(b.slice(0,2),c.slice(0,2));
    assert.equal(a[2],-depth/2);assert.equal(c[2],depth/2);
    for(let j=i;j<i+6;j++)assert.equal(n.getZ(index[j]),0);
   }
  }finally{g.dispose();}
 }
 for(const depth of [0,-1,NaN,Infinity])assert.throws(()=>v6.flatGeometry(T,doc,depth),/depth/);
});
test("V6 extrudes concave, nested and disconnected mask outlines without moving XY points",async()=>{
 const T=await three(),w=40,h=32,data=mask(w,h,(x,y)=>(x>=3&&x<=24&&y>=3&&y<=26&&!(x>=8&&x<=19&&y>=8&&y<=21)&&!(x>=20&&y>=23))||(x>=11&&x<=15&&y>=11&&y<=16)||(x>=30&&x<=34&&y>=8&&y<=18));
 const doc=v6.maskOutline(data,w,h,2,5,-3),g=v6.flatGeometry(T,doc,17);
 try{
  assert.equal(g.userData.v6.wallQuads,doc.pointCount);assert.equal(g.boundingBox.max.z-g.boundingBox.min.z,17);
  const xy=new Set(doc.regions.flatMap(r=>[r.outer,...r.holes]).flatMap(r=>r.points.map(p=>[Math.fround(p.x),Math.fround(p.y)].join(","))));
  const p=g.attributes.position;for(let i=0;i<p.count;i++)assert.ok(xy.has([p.getX(i),p.getY(i)].join(",")));
  assert.ok([...g.attributes.normal.array].every(Number.isFinite));
 }finally{g.dispose();}
});

test("V6 independent studio materials restore light response and unlit debug colors",async()=>{
 const T=await three(),a=v6.createMaterials(T,{color:"#ffeeaa",metallic:80,opacity:70}),b=v6.createMaterials(T,{}),d=v6.createMaterials(T,{},true);
 const env=a.materials[0].envMap;let disposed=0;env.addEventListener("dispose",()=>disposed++);
 try{
  assert.equal(a.materials.length,3);assert.ok(a.materials.every(m=>m.isMeshPhysicalMaterial&&m.envMap===env));
  assert.equal(b.materials[0].envMap,env);assert.equal(a.materials[0].metalness,.8);assert.equal(a.materials[0].opacity,.7);
  a.setTimelineLighting(true);assert.equal(a.materials[0].envMapIntensity,.35);
  a.setTimelineLighting(false);assert.equal(a.materials[0].envMapIntensity,1.35);
  a.update({color:"#ffffff",sideColor:"#778899",opacity:100,transmission:20});assert.equal(a.materials[1].color.getHexString(),"778899");assert.equal(a.materials[0].transmission,.2);assert.equal(a.materials[0].transparent,false);
  assert.ok(d.materials.every(m=>m.isMeshBasicMaterial));d.update({color:"#000000"});assert.equal(d.materials[0].color.getHex(),0xffffff);
  a.dispose();assert.equal(disposed,0);b.dispose();assert.equal(disposed,1);
 }finally{a.dispose();b.dispose();d.dispose();}
});

test("V6 separates disconnected solids without splitting holes or moving points",async()=>{
 const T=await three(),doc=v6.makeOutline([rectangle(0,0,20,20),rectangle(4,4,16,16),rectangle(7,7,10,10),rectangle(30,0,40,3),rectangle(30,6,40,9)]);
 const parts=v6.splitRegions(doc);
 assert.equal(parts.length,4);assert.equal(parts.filter(p=>p.holeCount===1).length,1);
 assert.equal(parts.reduce((n,p)=>n+p.pointCount,0),doc.pointCount);
 assert.ok(parts.every(p=>p.regions.length===1&&p.bounds===doc.bounds));
 const g=v6.flatGeometry(T,doc,16);
 try{
  const ranges=g.userData.v6.regions;assert.equal(ranges.length,4);
  assert.equal(g.groups.length,2);assert.equal(g.userData.v6.bevelApplied,false);
  const index=g.index.array;
  for(const r of ranges){
   const local=v6.flatGeometry(T,parts[r.id],16);
   try{
    assert.equal(local.attributes.position.count,r.vertexCount);
    for(const attr of ["position","normal","uv"]){
     const a=g.attributes[attr],b=local.attributes[attr],offset=r.vertexStart*a.itemSize;
     assert.deepEqual(a.array.slice(offset,offset+b.array.length),b.array);
    }
    for(const [start,count,group] of [[r.capStart,r.capCount,0],[r.sideStart,r.sideCount,1]]){
     const actual=Array.from(index.slice(start,start+count));
     assert.ok(actual.every(i=>i>=r.vertexStart&&i<r.vertexStart+r.vertexCount));
     const lg=local.groups[group];
     assert.deepEqual(actual.map(i=>i-r.vertexStart),Array.from(local.index.array.slice(lg.start,lg.start+lg.count)));
    }
   }finally{local.dispose();}
  }
  assert.equal(ranges.reduce((n,r)=>n+r.vertexCount,0),g.attributes.position.count);
  assert.equal(ranges.reduce((n,r)=>n+r.capCount+r.sideCount,0),index.length);
 }finally{g.dispose();}
});

test("V6 fixed component pivots preserve center offsets under independent scaling and shared movement",async()=>{
 const T=await three(),doc=v6.makeOutline([rectangle(-8,1,8,5),rectangle(-12,-9,12,-3),rectangle(20,-7,36,9),rectangle(24,-4,32,6)]);
 const parts=v6.splitRegions(doc),translation={x:123,y:-45},overall={x:12,y:0};
 assert.equal(parts.length,3);
 assert.deepEqual(parts[0].captionCenter,overall);
 const ordered=parts.slice().sort((a,b)=>a.center.x-b.center.x||a.center.y-b.center.y);
 assert.deepEqual(ordered.map(p=>p.center),[{x:0,y:-6},{x:0,y:3},{x:28,y:1}]);
 const centers=ordered.map((p,i)=>v6.transformRegionPoint(p,p.center,[.2,.5,.8][i],translation));
 for(let i=0;i<ordered.length;i++){
  const p=ordered[i],scale=[.2,.5,.8][i];
  assert.deepEqual(p.centerOffset,{x:p.center.x-overall.x,y:p.center.y-overall.y});
  assert.deepEqual(centers[i],{x:p.center.x+translation.x,y:p.center.y+translation.y});
  for(const ring of [p.regions[0].outer,...p.regions[0].holes])for(const q of ring.points){
   const moved=v6.transformRegionPoint(p,q,scale,translation);
   assert.ok(Math.abs(moved.x-centers[i].x-(q.x-p.center.x)*scale)<1e-10);
   assert.ok(Math.abs(moved.y-centers[i].y-(q.y-p.center.y)*scale)<1e-10);
  }
  for(let j=0;j<i;j++){
   assert.equal(centers[i].x-centers[j].x,p.center.x-ordered[j].center.x);
   assert.equal(centers[i].y-centers[j].y,p.center.y-ordered[j].center.y);
  }
 }
 const a=v6.flatGeometry(T,doc,16),b=v6.flatGeometry(T,doc,32);
 try{
  assert.deepEqual(a.userData.v6.captionCenter,overall);
  assert.deepEqual(a.userData.v6.regions.map(r=>[r.center,r.centerOffset]),b.userData.v6.regions.map(r=>[r.center,r.centerOffset]));
  assert.deepEqual(a.userData.v6.regions.map(r=>r.center),parts.map(p=>p.center));
 }finally{a.dispose();b.dispose();}
 assert.throws(()=>v6.transformRegionPoint(parts[0],{x:0,y:0},0),/transform/);
});

test("V6 reverse clipping shrinks outer cap and expands holes, retaining corresponding vertices",async()=>{
 const T=await three(),doc=v6.makeOutline([rectangle(0,0,20,20),rectangle(5,5,15,15),rectangle(30,0,34,3)]);
 const before=JSON.stringify(doc),flat=v6.flatGeometry(T,doc,16),g=v6.flatGeometry(T,doc,16,{bevelEnabled:true,bevelSize:2,bevelThickness:3,bevelSegments:8});
 try{
  assert.equal(JSON.stringify(doc),before);assert.equal(g.groups.length,3);assert.equal(g.userData.v6.bevelApplied,true);
  const [a,b]=g.userData.v6.regions;assert.equal(a.clip.width,2);assert.equal(b.clip.width,0);assert.equal(b.clip.depth,0);assert.equal(b.bevelCount,0);assert.match(b.clip.reason,/auto shrink off/);
  assert.equal(a.clip.cap[0].length,4);assert.equal(a.clip.cap[1].length,4);
  assert.deepEqual(a.clip.cap[0][0],{x:2,y:2});
  const hole=a.clip.cap[1];assert.equal(Math.min(...hole.map(p=>p.x)),3);assert.equal(Math.max(...hole.map(p=>p.x)),17);
  assert.deepEqual(g.boundingBox.min.toArray(),flat.boundingBox.min.toArray());assert.deepEqual(g.boundingBox.max.toArray(),flat.boundingBox.max.toArray());
  const {position:p,normal:n}=g.attributes,idx=g.index.array,edge=new Map();
  const pt=i=>[p.getX(i),p.getY(i),p.getZ(i)];
  for(let i=0;i<idx.length;i+=3){
   const a=pt(idx[i]),b=pt(idx[i+1]),c=pt(idx[i+2]),u=b.map((x,k)=>x-a[k]),v=c.map((x,k)=>x-a[k]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
   assert.ok(cross[0]*n.getX(idx[i])+cross[1]*n.getY(idx[i])+cross[2]*n.getZ(idx[i])>0);
   for(const [s,t] of [[a,b],[b,c],[c,a]]){const k=[s.join(","),t.join(",")].sort().join("|");edge.set(k,(edge.get(k)||0)+1);}
  }
  assert.ok([...edge.values()].every(n=>n===2));
  for(const r of g.userData.v6.regions)for(let j=r.sideStart;j<r.sideStart+r.sideCount;j+=6){const [a,b,c,d,e,f]=Array.from(idx.slice(j,j+6),pt);assert.deepEqual(a.slice(0,2),f.slice(0,2));assert.deepEqual(b.slice(0,2),c.slice(0,2));}
  const off=v6.flatGeometry(T,doc,16,{bevelEnabled:false,bevelSize:2,bevelThickness:3});try{assert.deepEqual(off.index.array,flat.index.array);assert.deepEqual(off.attributes.position.array,flat.attributes.position.array);}finally{off.dispose();}
 }finally{flat.dispose();g.dispose();}
});
test("V6 clipped concave cap retains original point order and rejects collapse",()=>{
 const ring=[{x:0,y:0},{x:4,y:0},{x:4,y:6},{x:12,y:6},{x:12,y:10},{x:0,y:10}];
 const [cap]=v6.clippedCap([ring],1);
 assert.deepEqual(cap,[{x:1,y:1},{x:3,y:1},{x:3,y:7},{x:11,y:7},{x:11,y:9},{x:1,y:9}]);
 assert.throws(()=>v6.clippedCap([ring],3));
});

test("V6 keeps the original raster shoulder but cuts a visible cap past tiny raster corners",async()=>{
 const T=await three(),w=100,h=80,data=mask(w,h,(x,y)=>x>=8&&x<=91&&y>=8&&y<=71&&!(x>=32&&x<=67&&y>=28&&y<=51));
 const doc=v6.maskOutline(data,w,h,4),before=JSON.stringify(doc),g=v6.flatGeometry(T,doc,16,{bevelEnabled:true,bevelSize:1,bevelThickness:2});
 try{
  const r=g.userData.v6.regions[0],clip=r.clip;assert.equal(clip.width,1,JSON.stringify({width:clip.width,reason:clip.reason}));
  assert.equal(clip.mode,"clipped-band");assert.ok(clip.removed>0);assert.equal(JSON.stringify(doc),before);
  assert.ok(g.groups[2].count>0);assert.equal(clip.depth,2);
  const p=g.attributes.position,idx=g.index.array,side=new Set();
  for(let i=r.sideStart;i<r.sideStart+r.sideCount;i++){const k=idx[i];side.add(p.getX(k)+","+p.getY(k));}
  for(const ring of [doc.regions[0].outer,...doc.regions[0].holes])for(const q of ring.points)assert.ok(side.has(Math.fround(q.x)+","+Math.fround(q.y)));
  const edges=new Map(),pt=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<idx.length;i+=3)for(let j=0;j<3;j++){const key=[pt(idx[i+j]),pt(idx[i+(j+1)%3])].sort().join("|");edges.set(key,(edges.get(key)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2),"closed manifold");
 }finally{g.dispose();}
});

test("V6 offset collision gate can be bypassed independently of winding and area checks",()=>{
 const ring=rectangle(0,0,4,3);
 assert.throws(()=>v6.clippedCap([ring],2.5),/offset collision/);
 const [cap]=v6.clippedCap([ring],2.5,false);
 assert.equal(cap.length,4);
 assert.deepEqual(cap[0],{x:2.5,y:2.5});
 assert.throws(()=>v6.clippedCap([ring],1.5,false),/collapsed ring/);
 assert.equal(v6.collisionOptions({},"").collisionCheck,false);
 assert.equal(v6.collisionOptions({},"?caption3dv6collision=1").collisionCheck,true);
 assert.equal(v6.collisionOptions({collisionCheck:true},"").collisionCheck,true);
});
test("V6 collision experiment preserves flat mesh and exposes the selected mode",async()=>{
 const T=await three(),doc=v6.makeOutline([rectangle(0,0,20,20)]);
 const g=v6.flatGeometry(T,doc,16,{bevelEnabled:true,bevelSize:2,bevelThickness:2,collisionCheck:false});
 try{assert.equal(g.userData.v6.collisionCheck,false);assert.equal(g.userData.v6.regions[0].clip.width,2);}finally{g.dispose();}
});

test("V6 uses exact requested width or flat fallback without shrinking",async()=>{
 const T=await three(),doc=v6.makeOutline([rectangle(0,0,4,3)]);
 for(const collisionCheck of [true,false]){
  for(const width of [1,1.5,2]){
   const g=v6.flatGeometry(T,doc,16,{bevelEnabled:true,bevelSize:width,bevelThickness:2,collisionCheck});
   try{const r=g.userData.v6.regions[0];assert.equal(r.clip.width,width===1?1:0);assert.equal(r.clip.depth,width===1?2:0);assert.equal(r.bevelCount>0,width===1);if(width!==1)assert.match(r.clip.reason,/auto shrink off/);}finally{g.dispose();}
  }
 }
});

// A triangulator may omit a nearly straight boundary point after Float32
// inset rounding. The cap must still share that exact vertex with the wall.
test("V6 cap retry restores near-collinear boundary vertices without moving them",()=>{
 const ring=[{x:100,y:100},{x:110,y:100.00001525878906},{x:120,y:100},{x:120,y:120},{x:100,y:120}];
 const T={Vector2:class{constructor(x,y){this.x=x;this.y=y;}},ShapeUtils:{triangulateShape(outer){return outer.length===5?[[0,2,3],[0,3,4]]:[[0,1,2],[0,2,3]];}}};
 const data=v6.capFaces(T,[ring]);assert.deepEqual(data.points.slice(0,5),ring);
 const edges=new Map();for(const f of data.faces)for(let i=0;i<3;i++){const key=[f[i],f[(i+1)%3]].sort((a,b)=>a-b).join(":");edges.set(key,(edges.get(key)||0)+1);}
 for(let i=0;i<5;i++)assert.equal(edges.get([i,(i+1)%5].sort((a,b)=>a-b).join(":")),1);
 assert.equal(edges.get("0:2"),undefined);
 const invalid=ring.map(p=>({...p}));invalid[1].y=102;assert.throws(()=>v6.capFaces(T,[invalid]),/unmatched cap edge/);
});

// Regression from the reported caption: outline and geometry only.
test("V6 topology-changing bevel restores all three real subtitle regions at 3px",async()=>{
 const T=await three(),fixture=require("./fixtures/v6-subtitle-outline.json"),before=JSON.stringify(fixture.outline),g=v6.flatGeometry(T,fixture.outline,16,{...fixture.geometry,collisionCheck:false});
 try{const rs=g.userData.v6.regions;assert.equal(rs.length,3);assert.equal(JSON.stringify(fixture.outline),before);for(const r of rs){assert.equal(r.clip.width,3,r.clip.reason);assert.equal(r.clip.depth,2);assert.ok(r.bevelCount>0);assert.deepEqual(r.center,v6.splitRegions(fixture.outline)[r.id].center);}
  assert.ok(rs[0].clip.capRegions>1);const p=g.attributes.position,idx=g.index.array,edges=new Map(),pt=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<idx.length;i+=3)for(let j=0;j<3;j++){const key=[pt(idx[i+j]),pt(idx[i+(j+1)%3])].sort().join("|");edges.set(key,(edges.get(key)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2),"closed manifold");
 }finally{g.dispose();}
});

test("V6 material-only adapter switches complete face PBR without touching mesh",async()=>{
 const T=await three(),M=require("../engine/tokie-materials.js"),p=M.normalize({...M.preset("gold"),sidePbrOverride:true,sideRoughness:68,sideMetallic:25,sideOpacity:80,bevelPbrOverride:true,bevelOpticalThickness:40,bevelTransmission:45,bevelEmission:20,bevelEmissionColor:"#ff0000"});
 const surface=v6.createMaterials(T,p),geometry=v6.flatGeometry(T,v6.makeOutline([rectangle(0,0,20,20)]),16,{bevelEnabled:true,bevelSize:2,bevelThickness:2}),mesh=new T.Mesh(geometry,surface.materials),pos=geometry.attributes.position.array.slice(),idx=geometry.index.array.slice();
 const loaded=preview.wrapV6MaterialControls({model:mesh,updatePBR:surface.update,dispose(){surface.dispose();geometry.dispose();}},p);
 try{
  const [front,side,bevel]=mesh.material;
  assert.equal(side.roughness,.68);assert.equal(side.metalness,.25);assert.equal(side.opacity,.8);assert.equal(side.transparent,true);
  assert.equal(bevel.transmission,.45);assert.equal(bevel.emissiveIntensity,.2);assert.equal(bevel.thickness,40);assert.equal(p.bevelThickness,2);
  loaded.updatePBR({...p,faceMaterialMode:"common"});
  for(const face of [side,bevel]){for(const key of ["roughness","metalness","opacity","transmission","specularIntensity","ior","thickness","clearcoat","clearcoatRoughness","anisotropy","iridescence","iridescenceIOR","dispersion","emissiveIntensity","transparent","depthWrite"])assert.equal(face[key],front[key],key);assert.equal(face.color.getHex(),front.color.getHex());assert.equal(face.emissive.getHex(),front.emissive.getHex());assert.deepEqual(face.iridescenceThicknessRange,front.iridescenceThicknessRange);}
  loaded.updatePBR(p);assert.equal(side.roughness,.68);assert.equal(bevel.transmission,.45);assert.equal(bevel.thickness,40);assert.equal(side.color.getHexString(),p.sideColor.slice(1));
  assert.equal(mesh.geometry,geometry);assert.equal(mesh.material,surface.materials);assert.deepEqual(geometry.attributes.position.array,pos);assert.deepEqual(geometry.index.array,idx);
 }finally{loaded.dispose();}
});
