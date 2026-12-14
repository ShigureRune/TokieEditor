const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const E=require("../engine/tokie-outline-extrusion.js"),F=require("../engine/visual-filters.js"),P=require("../engine/tokie-model-preview.js");
const pixels=(w,h,fn)=>new Uint8ClampedArray(Array.from({length:w*h},(_,i)=>fn(i%w,Math.floor(i/w))).flat());
test("solid rectangle has merged caps and no interior sides",()=>{
 const a=E.build(4,3,pixels(4,3,()=>[255,0,0,255]),{depth:10});
 assert.equal(a.occupied,12);assert.equal(a.capQuads,2);assert.equal(a.sideQuads,14);
 assert.equal(a.indices.length,96);assert.ok(Math.abs(Math.max(...a.position.filter((_,i)=>i%3===2))-.05)<1e-6);
 for(let i=0;i<a.indices.length;i+=3){
  const vs=Array.from(a.indices.slice(i,i+3),j=>Array.from(a.position.slice(j*3,j*3+3)));
  const u=vs[1].map((v,j)=>v-vs[0][j]),v=vs[2].map((v,j)=>v-vs[0][j]);
  const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],n=a.normal.slice(a.indices[i]*3,a.indices[i]*3+3);
  assert.ok(cross.reduce((s,x,j)=>s+x*n[j],0)>0);
 }
});
test("holes, separate components and alpha thresholds remain intact",()=>{
 const hole=E.build(3,3,pixels(3,3,(x,y)=>[1,2,3,x===1&&y===1?0:255]));
 assert.equal(hole.occupied,8);assert.equal(hole.sideQuads,16);assert.equal(hole.capQuads,8);
 const diagonal=E.build(2,2,pixels(2,2,(x,y)=>[1,2,3,x===y?128:0]));
 assert.equal(diagonal.occupied,2);assert.equal(diagonal.sideQuads,8);assert.equal(diagonal.translucent,true);
 assert.throws(()=>E.build(2,2,pixels(2,2,()=>[1,2,3,0])));
 assert.throws(()=>E.build(2,2,pixels(2,2,()=>[1,2,3,128]),{threshold:60}));
 assert.throws(()=>E.settings({depth:0}));assert.throws(()=>E.settings({threshold:101}));
});
test("baked chroma keeps alpha and source untouched, including multiple keys",()=>{
 const a=new Uint8ClampedArray([0,255,0,255,255,0,0,180,0,0,255,255,0,170,0,255]);
 const v=F.defaults("chroma"),b=E.keyedPixels(4,1,a,{chroma:v,visualChain:[{type:"chroma",value:{...v,color:"#0000ff"}}]},F);
 assert.equal(b[3],0);assert.equal(b[7],180);assert.equal(b[11],0);assert.ok(b[15]>0&&b[15]<255);assert.equal(a[3],255);
});
test("GLB embeds its PNG and uses a valid indexed, textured mesh",()=>{
 const m=E.build(1,1,new Uint8Array([1,2,3,128]));
 const png=Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII=","base64"));
 const bytes=E.glb(m,png),doc=P.validate(bytes);
 assert.equal(doc.materials[0].alphaMode,"BLEND");assert.equal(doc.accessors[3].count,36);assert.equal(doc.images[0].mimeType,"image/png");assert.equal(doc.samplers[0].magFilter,9728);
 const view=doc.bufferViews[4],off=28+new DataView(bytes).getUint32(12,true)+view.byteOffset;
 assert.deepEqual(new Uint8Array(bytes,off,view.byteLength),png);
});
test("UI registers a new model without removing source, on independent engine",()=>{
 const h=fs.readFileSync("index.html","utf8");
 assert.ok(h.includes("TokieOutlineExtrusion.fromFile(source.file"));
 assert.ok(h.includes("await addFiles([result.file],track,at)"));
 assert.ok(h.includes("outlineExtrusionPanel"));assert.ok(h.includes("engine/tokie-outline-extrusion.js?rev="));
});
