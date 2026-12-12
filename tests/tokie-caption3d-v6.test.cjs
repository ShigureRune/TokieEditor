const test=require("node:test"),assert=require("node:assert/strict");
const v6=require("../engine/tokie-caption3d-v6.js"),preview=require("../engine/tokie-model-preview.js");

test("V6 foundation is explicitly selected without changing legacy defaults",()=>{
 assert.equal(preview.caption3DVersion(""),"v5");
 assert.equal(preview.caption3DVersion("?caption3dv6=0"),"v5");
 assert.equal(preview.caption3DVersion("?caption3dv6=1"),"v6");
 assert.equal(preview.caption3DVersion("?caption3dv6=1&caption3dv2=0"),"v6");
 assert.equal(preview.caption3DVersion("?caption3dv3=1"),"v3");
 assert.equal(preview.caption3DVersion("?caption3dv3=0"),"v2");
 assert.equal(preview.caption3DVersion("?caption3dv2=0"),"v1");
});
test("V6 is deliberately empty and does not create any mesh",async()=>{
 assert.equal(v6.describe().implemented,false);
 assert.equal(v6.describe().triangles,0);
 assert.equal(v6.describe().vertices,0);
 assert.equal(await v6.load({text:"字幕"},{bevelEnabled:false},{}),null);
 assert.equal(await v6.load({text:"字幕"},{bevelEnabled:true},{}),null);
});
test("V6 preview dispatch never enters V2-V5 or the legacy rendering path",async()=>{
 const saved=new Map();
 for(const key of ["location","TokieCaption3DV6","TokieCaption3DV2","document"]){
  saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
 }
 const fail=()=>{throw Error("legacy path entered");};
 try{
  Object.defineProperty(globalThis,"location",{configurable:true,value:{search:"?caption3dv6=1"}});
  Object.defineProperty(globalThis,"TokieCaption3DV6",{configurable:true,value:v6});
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
